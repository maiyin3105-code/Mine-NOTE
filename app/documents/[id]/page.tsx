"use client";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import {
  MousePointer2, FilePlus, StickyNote as StickyIcon, MessageSquare, Undo2, Redo2,
  ZoomIn, ZoomOut, Bookmark, BookmarkCheck, Search, List, PanelLeft, Maximize2, Minimize2, BookOpenText,
  ScanText, GraduationCap, ChevronUp, ChevronDown, Trash2, Underline, Copy, Download, AlertCircle, X,
} from "lucide-react";
import { db, logActivity, uid } from "@/lib/db";
import { getPdfjs, processDoc, runOcr } from "@/lib/docprocess";
import { INSERT_PAGE_BASE } from "@/lib/types";
import type { DocPage, InsertedPage, PageAnnotations, PenKind, StickyNote, Stroke, TemplateKind, TextBox, TextMark } from "@/lib/types";
import TextBoxLayer, { focusBox } from "@/components/TextBoxLayer";
import StickyLayer, { onNote, STICKY_COLORS, STICKY_W, type StickyEffect } from "@/components/StickyLayer";
import { flushSync } from "react-dom";
import { ERASER_SIZES, isPen } from "@/components/InkLayer";
import InkLayer, { type InkTool } from "@/components/InkLayer";
import InkToolbar, { inkProps, useBrushes } from "@/components/InkToolbar";
import PaperBg, { TemplateGrid } from "@/components/PaperBg";
import { Modal } from "@/components/ui";
import { usePageTitle, useFocusMode } from "@/components/AppShell";
import { useSettings } from "@/lib/settings";

type Tool = "select" | PenKind | "eraser" | "lasso" | "text" | "sticky" | "comment";
type PDFDoc = Awaited<ReturnType<Awaited<ReturnType<typeof getPdfjs>>["getDocument"]>["promise"]>;

const NOTE_COLORS = ["#f6e3a6", "#f3c9b8", "#cfe1c6", "#c9dbe8"];

const emptyAnn = (docId: string, page: number): PageAnnotations => ({ id: `${docId}:${page}`, docId, page, strokes: [], marks: [], notes: [], updatedAt: 0 });

export default function ReaderPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { settings } = useSettings();
  const { focus, setFocus } = useFocusMode();
  const doc = useLiveQuery(() => db.documents.get(id), [id]);
  const pages = useLiveQuery(() => db.docPages.where("docId").equals(id).sortBy("index"), [id]);
  const ready = doc?.status === "ready" && pages !== undefined;
  usePageTitle(doc?.name);

  const [anns, setAnns] = useState<Record<number, PageAnnotations>>({});
  const [annLoaded, setAnnLoaded] = useState(false);
  const HL_COLORS = settings.highlightColors;
  const hidden = (t: string) => settings.hiddenReaderTools.includes(t);
  const [tool, setTool] = useState<Tool>("select");
  const brushes = useBrushes();
  const [inserting, setInserting] = useState(false);
  const [editingBox, setEditingBox] = useState<string | null>(null);
  const [insertSide, setInsertSide] = useState<"before" | "after">("after");
  const [insertAt, setInsertAt] = useState("1"); // 1-based page number, as typed
  const [insertAnchor, setInsertAnchor] = useState<InsertedPage | null>(null); // "after this note page"
  useEffect(() => { if (settings.autoFocusReader) setFocus(true); return () => setFocus(false); }, [settings.autoFocusReader, setFocus]);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<"page" | "reflow">("page");
  const [side, setSide] = useState<"toc" | "search" | "bookmarks" | "notes" | null>(null);
  const [curPage, setCurPage] = useState(0);
  const [mainW, setMainW] = useState(800);
  const [pdf, setPdf] = useState<PDFDoc | null>(null);
  const [ratios, setRatios] = useState<number[]>([]);
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [ocrMsg, setOcrMsg] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [openNote, setOpenNote] = useState<string | null>(null);
  const [sel, setSel] = useState<{ x: number; y: number; page: number; rects: TextMark["rects"]; text: string } | null>(null);
  const [searchQ, setSearchQ] = useState("");
  const [flash, setFlash] = useState<number | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const undo = useRef<{ page: number; before: PageAnnotations; after: PageAnnotations }[]>([]);
  const redo = useRef<{ page: number; before: PageAnnotations; after: PageAnnotations }[]>([]);
  const [, force] = useState(0);
  const saveTimers = useRef<Record<number, number>>({});
  const restored = useRef(false);

  // ---- load annotations once
  useEffect(() => {
    db.annotations.where("docId").equals(id).toArray().then((rows) => {
      const m: Record<number, PageAnnotations> = {};
      rows.forEach((r) => (m[r.page] = r));
      setAnns(m);
      setAnnLoaded(true);
    });
  }, [id]);

  // ---- mark opened
  useEffect(() => {
    if (!doc?.id) return;
    db.documents.update(doc.id, { lastOpenedAt: Date.now() });
    logActivity("read", `Đọc “${doc.name}”`, doc.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.id]);

  // ---- measure
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setMainW(el.clientWidth));
    ro.observe(el);
    setMainW(el.clientWidth);
    return () => ro.disconnect();
  }, [doc?.status, pages === undefined]);

  // ---- load source (pdf / image)
  useEffect(() => {
    if (!doc || doc.status !== "ready") return;
    let cancelled = false;
    let made: string | null = null;
    let loaded: PDFDoc | null = null;
    (async () => {
      const f = await db.files.get(doc.id);
      if (!f) return;
      if (doc.type === "pdf") {
        const pdfjs = await getPdfjs();
        const p = await pdfjs.getDocument({ data: new Uint8Array(await f.blob.arrayBuffer()) }).promise;
        if (cancelled) { p.loadingTask.destroy(); return; }
        loaded = p;
        setPdf(p);
        const first = (await p.getPage(1)).getViewport({ scale: 1 });
        const r0 = first.height / first.width;
        setRatios(Array(p.numPages).fill(r0));
        const rs: number[] = [];
        for (let i = 1; i <= Math.min(p.numPages, 600); i++) {
          const vp = (await p.getPage(i)).getViewport({ scale: 1 });
          rs.push(vp.height / vp.width);
          if (cancelled) return;
        }
        if (rs.some((r) => Math.abs(r - r0) > 0.01)) setRatios((old) => old.map((o, i) => rs[i] ?? o));
      } else if (doc.type === "image") {
        made = URL.createObjectURL(f.blob);
        const im = new Image();
        im.onload = () => !cancelled && setRatios([im.naturalHeight / im.naturalWidth]);
        im.src = made;
        setImgUrl(made);
      }
    })();
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
      loaded?.loadingTask.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.id, doc?.status, doc?.type]);

  const pageCount = doc?.pageCount ?? 0;
  const fitW = Math.min(Math.max(mainW - 36, 280), 920);
  const W = Math.round(fitW * zoom);

  // ---- current page tracking
  useEffect(() => {
    const el = mainRef.current;
    if (!el || view !== "page") return;
    let t = 0;
    const on = () => {
      cancelAnimationFrame(t);
      t = requestAnimationFrame(() => {
        const boxes = el.querySelectorAll<HTMLElement>("[data-page]");
        const mid = el.getBoundingClientRect().top + el.clientHeight * 0.35;
        let best = 0;
        boxes.forEach((b) => { if (b.getBoundingClientRect().top <= mid) best = Number(b.dataset.page); });
        setCurPage(best);
      });
    };
    el.addEventListener("scroll", on, { passive: true });
    on();
    return () => el.removeEventListener("scroll", on);
    // `ready`: the scroll box only exists once the document AND its pages have loaded. Before this fix the listener
    // was attached while the loading screen was showing, so the current page stayed at 1 (new pages went after page 1).
  }, [view, pageCount, ready]);

  useEffect(() => {
    if (!doc || !restored.current) return;
    const t = setTimeout(() => db.documents.update(doc.id, { lastPage: curPage }), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curPage]);

  const goTo = useCallback((p: number, smooth = true) => {
    const el = mainRef.current?.querySelector<HTMLElement>(`[data-page="${p}"],[data-vpage="${p}"]`);
    if (el && mainRef.current) {
      mainRef.current.scrollTo({ top: el.offsetTop - 12, behavior: smooth ? "smooth" : "auto" });
      setFlash(p);
      setTimeout(() => setFlash(null), 1200);
    }
  }, []);

  // restore last position
  useEffect(() => {
    if (!doc || restored.current || !annLoaded || pageCount === 0) return;
    if (doc.type === "pdf" && !ratios.length) return;
    restored.current = true;
    const qp = new URLSearchParams(window.location.search).get("page");
    const target = qp !== null && !isNaN(Number(qp)) ? Math.min(Number(qp), pageCount - 1) : doc.lastPage;
    if (target > 0) setTimeout(() => goTo(target, qp !== null), 80);
  }, [doc, annLoaded, ratios.length, pageCount, goTo]);

  // ---- annotation editing with undo/redo + autosave
  const persist = (page: number, a: PageAnnotations) => {
    window.clearTimeout(saveTimers.current[page]);
    saveTimers.current[page] = window.setTimeout(() => db.annotations.put(a), 350);
  };
  const commit = (page: number, mut: (a: PageAnnotations) => PageAnnotations, record = true) => {
    setAnns((prev) => {
      const before = prev[page] ?? emptyAnn(id, page);
      const after = { ...mut(before), updatedAt: Date.now() };
      if (record) { undo.current.push({ page, before, after }); redo.current = []; force((n) => n + 1); }
      persist(page, after);
      return { ...prev, [page]: after };
    });
  };
  const doUndo = () => {
    const op = undo.current.pop();
    if (!op) return;
    redo.current.push(op);
    setAnns((prev) => ({ ...prev, [op.page]: op.before }));
    persist(op.page, op.before);
    force((n) => n + 1);
  };
  const doRedo = () => {
    const op = redo.current.pop();
    if (!op) return;
    undo.current.push(op);
    setAnns((prev) => ({ ...prev, [op.page]: op.after }));
    persist(op.page, op.after);
    force((n) => n + 1);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("textarea,input")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });
  // flush pending saves on leave
  useEffect(() => () => { Object.values(saveTimers.current).forEach((t) => window.clearTimeout(t)); }, []);
  useEffect(() => {
    const flush = () => { Object.values(anns).forEach((a) => a.updatedAt && db.annotations.put(a)); };
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, [anns]);

  // ---- text selection → highlight / underline / ask AI
  useEffect(() => {
    if (tool !== "select") { setSel(null); return; }
    const on = () => {
      const s = window.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) { setSel(null); return; }
      const range = s.getRangeAt(0);
      const node = range.startContainer.nodeType === 1 ? (range.startContainer as Element) : range.startContainer.parentElement;
      const box = node?.closest<HTMLElement>("[data-page]");
      if (!box || !mainRef.current?.contains(box)) { setSel(null); return; }
      const br = box.getBoundingClientRect();
      const rects = Array.from(range.getClientRects())
        .filter((r) => r.width > 1 && r.height > 1 && r.bottom > br.top && r.top < br.bottom)
        .map((r) => ({ x: (r.left - br.left) / br.width, y: (r.top - br.top) / br.width, w: r.width / br.width, h: r.height / br.width }));
      const text = s.toString().trim();
      if (!rects.length || !text) { setSel(null); return; }
      const last = range.getBoundingClientRect();
      setSel({ x: Math.min(Math.max(last.left + last.width / 2, 150), window.innerWidth - 150), y: Math.max(last.top - 54, 70), page: Number(box.dataset.page), rects, text });
    };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, [tool]);

  const addMark = (style: TextMark["style"], color: string) => {
    if (!sel) return;
    const mark: TextMark = { id: uid(), style, color, rects: mergeRects(sel.rects), text: sel.text };
    commit(sel.page, (a) => ({ ...a, marks: [...a.marks, mark] }));
    window.getSelection()?.removeAllRanges();
    setSel(null);
  };

  const askAI = (text?: string) => {
    const q = text ? `Giải thích giúp mình đoạn sau trong tài liệu (trang ${(sel?.page ?? curPage) + 1}):\n\n"${text.slice(0, 1200)}"` : "";
    router.push(`/tutor?doc=${id}${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  };

  // ---- search
  const results = useMemo(() => {
    const t = searchQ.trim().toLowerCase();
    if (!t || !pages) return [];
    const out: { page: number; snippet: string; count: number }[] = [];
    for (const p of pages) {
      const low = p.text.toLowerCase();
      let idx = low.indexOf(t);
      if (idx < 0) continue;
      let count = 0;
      for (let k = idx; k >= 0; k = low.indexOf(t, k + t.length)) count++;
      const s = Math.max(0, idx - 50);
      out.push({ page: p.index, count, snippet: (s > 0 ? "…" : "") + p.text.slice(s, idx + t.length + 70).replace(/\s+/g, " ") + "…" });
    }
    return out;
  }, [searchQ, pages]);

  const allNotes = useMemo(() => {
    const list: { page: number; kind: string; text: string; id: string; color: string }[] = [];
    Object.values(anns).sort((a, b) => a.page - b.page).forEach((a) => {
      a.marks.forEach((m) => list.push({ page: a.page, kind: m.style === "underline" ? "Gạch chân" : "Tô sáng", text: m.text, id: m.id, color: m.color }));
      a.notes.forEach((n) => list.push({ page: a.page, kind: n.kind === "comment" ? "Bình luận" : "Ghi chú dán", text: n.text || "(trống)", id: n.id, color: n.color }));
      if (a.strokes.length) list.push({ page: a.page, kind: "Nét viết tay", text: `${a.strokes.length} nét`, id: `s${a.page}`, color: "#805b45" });
    });
    return list;
  }, [anns]);

  if (doc === undefined || pages === undefined) return <div className="content"><div className="row" style={{ marginTop: 40 }}><span className="spinner" /> Đang mở tài liệu…</div></div>;
  if (doc === null) return <div className="content"><div className="empty" style={{ marginTop: 30 }}><h3>Không tìm thấy tài liệu</h3><p>Tài liệu này có thể đã bị xóa.</p></div></div>;

  const bookmarked = doc.bookmarks.includes(curPage);
  const toggleBookmark = () => db.documents.update(doc.id, {
    bookmarks: bookmarked ? doc.bookmarks.filter((b) => b !== curPage) : [...doc.bookmarks, curPage].sort((a, b) => a - b),
  });
  const inkTool: InkTool = isPen(tool) || tool === "eraser" || tool === "lasso" || tool === "text" ? tool : "none";
  const ink = inkProps(inkTool, brushes);
  const inserts = doc.inserts ?? [];
  const keyOf = (x: InsertedPage) => x.pos ?? x.createdAt;
  const openInsert = (anchor: InsertedPage | null = null) => {
    // read the page in view straight from the screen, so the default is always the page being looked at
    const el = mainRef.current;
    let cur = curPage;
    if (el) {
      const mid = el.getBoundingClientRect().top + el.clientHeight * 0.35;
      el.querySelectorAll<HTMLElement>("[data-page]").forEach((b) => { if (b.getBoundingClientRect().top <= mid) cur = Number(b.dataset.page); });
    }
    setInsertAt(String(cur + 1));
    setInsertSide("after");
    setInsertAnchor(anchor);
    setInserting(true);
  };
  const addInsert = async (template: TemplateKind) => {
    setInserting(false);
    let after: number, pos: number;
    if (insertAnchor) {
      // right after an inserted note page, before the next one
      after = insertAnchor.after;
      const group = notesAfter(after);
      const next = group[group.indexOf(group.find((x) => x.id === insertAnchor.id)!) + 1];
      pos = next ? (keyOf(insertAnchor) + keyOf(next)) / 2 : keyOf(insertAnchor) + 1;
    } else {
      const n = Math.min(Math.max(1, parseInt(insertAt, 10) || 1), pageCount);
      if (insertSide === "after") {
        // directly after page n, ahead of any note pages already there
        after = n - 1;
        const group = notesAfter(after);
        pos = group.length ? keyOf(group[0]) - 1 : Date.now();
      } else {
        // directly before page n, after any note pages that already sit before it
        after = n - 2;
        const group = notesAfter(after);
        pos = group.length ? keyOf(group[group.length - 1]) + 1 : Date.now();
      }
    }
    const slot = Math.max(INSERT_PAGE_BASE - 1, ...inserts.map((x) => x.slot)) + 1;
    const ins: InsertedPage = { id: uid(), after, template, slot, createdAt: Date.now(), pos };
    await db.documents.update(doc.id, { inserts: [...inserts, ins] });
    setTimeout(() => goTo(slot), 150);
  };
  const removeInsert = async (ins: InsertedPage) => {
    if (!confirm("Xóa trang ghi chú này cùng mọi nét viết trên đó?")) return;
    await db.documents.update(doc.id, { inserts: inserts.filter((x) => x.id !== ins.id) });
    await db.annotations.delete(`${doc.id}:${ins.slot}`);
    setAnns((prev) => { const n = { ...prev }; delete n[ins.slot]; return n; });
  };
  function notesAfter(i: number) { return inserts.filter((x) => x.after === i).sort((a, b) => keyOf(a) - keyOf(b)); }
  const canReflow = pages.some((p) => p.text.trim());

  const pageHandlers = (i: number) => ({
    onStrokes: (s: Stroke[]) => commit(i, (a) => ({ ...a, strokes: s })),
    onAddNote: (x: number, y: number) => {
      if (tool === "text") {
        const tb = settings.textBox ?? { size: 20, color: settings.penColors[0] };
        const b: TextBox = { id: uid(), x: +x.toFixed(4), y: +Math.max(0, y - (tb.size / 800) * 0.75).toFixed(4), w: +Math.max(0.15, Math.min(0.6, 0.96 - x)).toFixed(4), text: "", size: tb.size, color: tb.color };
        // render the box and focus it inside the same tap, so the iPad keyboard opens right there
        flushSync(() => { commit(i, (a) => ({ ...a, boxes: [...(a.boxes ?? []), b] })); setEditingBox(b.id); });
        focusBox(b.id);
        return;
      }
      if (tool === "sticky") {
        const n: StickyNote = { id: uid(), x: +Math.min(x, 1 - STICKY_W - 0.01).toFixed(4), y: +y.toFixed(4), text: "", color: STICKY_COLORS[Math.floor(Math.random() * STICKY_COLORS.length)], kind: "sticky", open: true, createdAt: Date.now() };
        flushSync(() => commit(i, (a) => ({ ...a, notes: [...a.notes, n] })));
        document.querySelector<HTMLTextAreaElement>(`[data-note="${n.id}"] textarea`)?.focus({ preventScroll: true });
        return;
      }
      const n: StickyNote = { id: uid(), x, y, text: "", color: tool === "comment" ? "#c9dbe8" : NOTE_COLORS[0], kind: tool === "comment" ? "comment" : "sticky", open: true, createdAt: Date.now() };
      commit(i, (a) => ({ ...a, notes: [...a.notes, n] }));
      setOpenNote(n.id);
      setTool("select");
    },
    onNote: (nid: string, patch: Partial<StickyNote>) => commit(i, (a) => ({ ...a, notes: a.notes.map((n) => (n.id === nid ? { ...n, ...patch } : n)) }), false),
    onDeleteNote: (nid: string) => commit(i, (a) => ({ ...a, notes: a.notes.filter((n) => n.id !== nid) })),
    onDeleteMark: (mid: string) => commit(i, (a) => ({ ...a, marks: a.marks.filter((m) => m.id !== mid) })),
    onBoxes: (b: TextBox[]) => commit(i, (a) => ({ ...a, boxes: b }), false),
    onStickies: (list: StickyNote[], fx?: StickyEffect) => commit(i, (a) => {
      // text edits are not undo steps; moves, resizes, colour changes and deletes are
      const strokes = fx?.kind === "move"
        ? a.strokes.map((st) => (onNote(st, fx.rect) ? { ...st, points: st.points.map((q) => ({ ...q, x: +(q.x + fx.dx).toFixed(4), y: +(q.y + fx.dy).toFixed(4) })) } : st))
        : fx?.kind === "delete" ? a.strokes.filter((st) => !onNote(st, fx.rect)) : a.strokes;
      return { ...a, notes: [...list, ...a.notes.filter((n) => n.kind === "comment" && !list.some((x) => x.id === n.id))], strokes };
    }, !!fx || list.length !== (anns[i]?.notes.length ?? 0)),
    editingBox, setEditingBox,
  });
  const renderNote = (ins: InsertedPage) => (
    <PageView
      key={ins.id}
      index={ins.slot}
      template={ins.template}
      lineGap={settings.lineGap}
      onRemove={() => removeInsert(ins)}
      onInsertAfter={() => openInsert(ins)}
      W={W}
      ratio={ratios[Math.max(0, ins.after)] ?? (doc.type === "pdf" ? 1.294 : 1131 / 800)}
      docType="note"
      pdf={null}
      imgUrl={null}
      ann={anns[ins.slot] ?? emptyAnn(id, ins.slot)}
      inkTool={inkTool}
      tool={tool}
      ink={ink}
      penOnly={settings.penOnly}
      scrollEl={() => mainRef.current}
      flash={flash === ins.slot}
      openNote={openNote}
      setOpenNote={setOpenNote}
      {...pageHandlers(ins.slot)}
    />
  );

  if (doc.status !== "ready") {
    return (
      <div className="content">
        <div className="card pad-l" style={{ maxWidth: 640, margin: "40px auto" }}>
          {doc.status === "processing" ? (
            <div className="row"><span className="spinner" /> <span>Đang xử lý “{doc.name}”… (trích xuất văn bản để đọc và để AI hiểu nội dung)</span></div>
          ) : (
            <>
              <div className="row" style={{ marginBottom: 10, color: "#a35d44" }}><AlertCircle size={20} /> <b>{doc.status === "unsupported" ? "Không thể xem trước tệp này" : "Có lỗi khi xử lý tệp"}</b></div>
              <p className="soft" style={{ fontFamily: "var(--font-read)" }}>{doc.statusMessage}</p>
              <div className="row" style={{ marginTop: 16 }}>
                <DownloadOriginal docId={doc.id} name={doc.name} />
                {doc.status === "error" && <button className="btn" onClick={() => processDoc(doc.id)}>Thử xử lý lại</button>}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="reader">
      {side && (
        <aside className="reader-side open">
          <div className="row between" style={{ marginBottom: 10 }}>
            <div className="seg">
              <button className={side === "toc" ? "on" : ""} onClick={() => setSide("toc")} aria-label="Mục lục"><List size={16} /></button>
              <button className={side === "search" ? "on" : ""} onClick={() => setSide("search")} aria-label="Tìm"><Search size={16} /></button>
              <button className={side === "bookmarks" ? "on" : ""} onClick={() => setSide("bookmarks")} aria-label="Dấu trang"><Bookmark size={16} /></button>
              <button className={side === "notes" ? "on" : ""} onClick={() => setSide("notes")} aria-label="Ghi chú"><MessageSquare size={16} /></button>
            </div>
            <button className="btn icon small ghost" onClick={() => setSide(null)} aria-label="Đóng"><X size={18} /></button>
          </div>
          {side === "toc" && (
            <div className="col" style={{ gap: 2 }}>
              <div className="eyebrow" style={{ margin: "6px 0" }}>Mục lục</div>
              {doc.outline?.length ? doc.outline.map((o, i) => (
                <button key={i} className="check-row" style={{ paddingLeft: 6 + o.level * 14, border: 0, background: curPage === o.page ? "var(--surface)" : "transparent", textAlign: "left" }}
                  onClick={() => goTo(o.page)}>
                  <span className="grow" style={{ lineHeight: 1.35 }}>{o.title}</span><span className="tiny muted">{o.page + 1}</span>
                </button>
              )) : (
                <>
                  <p className="small muted">Tài liệu không có mục lục sẵn. Chọn trang:</p>
                  {Array.from({ length: pageCount }).map((_, i) => (
                    <button key={i} className="check-row" style={{ border: 0, background: curPage === i ? "var(--surface)" : "transparent", textAlign: "left" }} onClick={() => goTo(i)}>
                      <span className="grow">Trang {i + 1}</span>
                      <span className="tiny muted" style={{ maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pages[i]?.text.slice(0, 40)}</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
          {side === "search" && (
            <div className="col">
              <input className="input" autoFocus placeholder="Tìm trong tài liệu…" value={searchQ} onChange={(e) => setSearchQ(e.target.value)} />
              {searchQ && <div className="tiny muted">{results.length ? `${results.reduce((a, r) => a + r.count, 0)} kết quả trên ${results.length} trang` : "Không tìm thấy."}</div>}
              {doc.ocrState === "needed" && <div className="notice warn small">Một số trang là ảnh quét, chưa có chữ để tìm. Hãy chạy OCR.</div>}
              {results.map((r) => (
                <button key={r.page} className="src-item" onClick={() => goTo(r.page)}>
                  <b style={{ whiteSpace: "nowrap" }}>Tr. {r.page + 1}</b><span>{highlightTerm(r.snippet, searchQ)}</span>
                </button>
              ))}
            </div>
          )}
          {side === "bookmarks" && (
            <div className="col">
              <button className="btn small" onClick={toggleBookmark}>{bookmarked ? <BookmarkCheck size={16} /> : <Bookmark size={16} />} {bookmarked ? "Bỏ dấu trang này" : `Đánh dấu trang ${curPage + 1}`}</button>
              {doc.bookmarks.length === 0 && <p className="small muted">Chưa có dấu trang.</p>}
              {doc.bookmarks.map((b) => (
                <button key={b} className="src-item" onClick={() => goTo(b)}><BookmarkCheck size={15} color="var(--gold)" /> <span><b>Trang {b + 1}</b> — {pages[b]?.text.slice(0, 60) || ""}</span></button>
              ))}
            </div>
          )}
          {side === "notes" && (
            <div className="col">
              <div className="eyebrow">Đánh dấu & ghi chú</div>
              {allNotes.length === 0 && <p className="small muted">Chưa có ghi chú.</p>}
              {allNotes.map((n) => (
                <button key={n.id} className="src-item" onClick={() => goTo(n.page)}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: n.color, flexShrink: 0, marginTop: 4 }} />
                  <span><b>{n.page >= INSERT_PAGE_BASE ? "Trang ghi chú" : `Tr. ${n.page + 1}`} · {n.kind}</b><br />{n.text.slice(0, 120)}</span>
                </button>
              ))}
            </div>
          )}
        </aside>
      )}

      <div className={`reader-main ${view === "reflow" ? "reflow-on" : ""}`} ref={mainRef}>
        <div className="tool-dock" style={{ paddingTop: 8 }}>
          <div className="toolbar">
            <button className={`btn icon small ${side ? "on" : "ghost"}`} onClick={() => setSide(side ? null : "toc")} aria-label="Bảng bên" title="Mục lục, tìm kiếm, ghi chú"><PanelLeft size={18} /></button>
            {view === "page" && (
              <>
                <span className="sep" />
                <ToolBtn on={tool === "select"} onClick={() => setTool("select")} label="Chọn chữ để tô sáng"><MousePointer2 size={18} /></ToolBtn>
                <InkToolbar tool={inkTool} setTool={(t) => setTool(t === "none" ? "select" : t)} brushes={brushes} hide={hidden} />
                <span className="sep" />
                {!hidden("sticky") && <ToolBtn on={tool === "sticky"} onClick={() => setTool("sticky")} label="Ghi chú dán (chạm vào trang)"><StickyIcon size={18} /></ToolBtn>}
                {!hidden("comment") && <ToolBtn on={tool === "comment"} onClick={() => setTool("comment")} label="Bình luận (chạm vào trang)"><MessageSquare size={18} /></ToolBtn>}
                <ToolBtn on={inserting} onClick={() => openInsert()} label="Thêm trang ghi chú (kẻ ngang, ô vuông, chấm…)"><FilePlus size={18} /></ToolBtn>
                {!hidden("undo") && <>
                <span className="sep" />
                <button className="btn icon small ghost" onClick={doUndo} disabled={!undo.current.length} aria-label="Hoàn tác"><Undo2 size={18} /></button>
                <button className="btn icon small ghost" onClick={doRedo} disabled={!redo.current.length} aria-label="Làm lại"><Redo2 size={18} /></button>
                </>}
                {!hidden("zoom") && <>
                <span className="sep" />
                <button className="btn icon small ghost" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))} aria-label="Thu nhỏ"><ZoomOut size={18} /></button>
                <span className="tiny" style={{ minWidth: 38, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
                <button className="btn icon small ghost" onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.15).toFixed(2)))} aria-label="Phóng to"><ZoomIn size={18} /></button>
                </>}
              </>
            )}
            <span className="sep" />
            {!hidden("bookmark") && <button className={`btn icon small ${bookmarked ? "on" : "ghost"}`} onClick={toggleBookmark} aria-label="Dấu trang"><Bookmark size={18} /></button>}
            {canReflow && !hidden("reflow") && (
              <button className={`btn icon small ${view === "reflow" ? "on" : "ghost"}`} onClick={() => setView(view === "page" ? "reflow" : "page")} title="Chế độ đọc (chữ dễ đọc, chỉnh cỡ chữ trong Cài đặt)" aria-label="Chế độ đọc"><BookOpenText size={18} /></button>
            )}
            {!hidden("focus") && <button className={`btn icon small ${focus ? "on" : "ghost"}`} onClick={() => setFocus(!focus)} aria-label="Tập trung" title="Chế độ tập trung">{focus ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>}
            {!hidden("ai") && <button className="btn small gold" onClick={() => askAI()} title="Hỏi AI Tutor về tài liệu này"><GraduationCap size={17} /> Hỏi AI</button>}
          </div>
        </div>

        {(doc.ocrState === "needed" || doc.ocrState === "partial" || ocrMsg) && (
          <div style={{ maxWidth: W, margin: "12px auto 0", padding: "0 16px" }}>
            <div className="notice gold">
              <ScanText size={20} style={{ flexShrink: 0 }} />
              <div className="grow">
                {ocrMsg ?? (doc.type === "image"
                  ? "Đây là ảnh. Chạy nhận dạng chữ (OCR) để tìm kiếm và để AI hiểu nội dung."
                  : `${pages.filter((p) => p.needsOcr && !p.ocr).length} trang có vẻ là ảnh quét (không có lớp chữ). Chạy OCR để AI đọc được các trang này.`)}
              </div>
              {(doc.ocrState === "needed" || doc.ocrState === "partial") && (
                <button className="btn small primary" disabled={ocrBusy} onClick={async () => {
                  setOcrBusy(true);
                  try { await runOcr(doc.id, setOcrMsg); } catch (e) { setOcrMsg(`OCR thất bại: ${typeof e === "string" ? e : (e as Error)?.message || "lỗi không xác định"}. Hãy thử lại.`); }
                  setOcrBusy(false);
                }}>{ocrBusy ? <span className="spinner" /> : <ScanText size={16} />} Chạy OCR</button>
              )}
            </div>
          </div>
        )}

        {view === "reflow" ? (
          <div className="reflow">
            <h1 style={{ marginBottom: 18 }}>{doc.name}</h1>
            {pages.map((p) => (
              <section key={p.index} className="rf-page" data-page={p.index}>
                <div className="rf-label">Trang {p.index + 1}{p.ocr ? " · văn bản OCR" : ""}</div>
                <div className="prose">{p.text ? p.text.split(/\n{2,}/).map((para, i) => <p key={i} style={{ whiteSpace: "pre-line" }}>{para}</p>) : <p className="muted">(Trang này không có chữ{p.needsOcr ? " — hãy chạy OCR" : ""})</p>}</div>
              </section>
            ))}
          </div>
        ) : (
          <div className="reader-pages">
            {notesAfter(-1).map((ins) => renderNote(ins))}
            {Array.from({ length: pageCount }).map((_, i) => (
              <Fragment key={i}>
              <PageView
                index={i}
                W={W}
                ratio={ratios[i] ?? (doc.type === "pdf" ? 1.294 : 1131 / 800)}
                docType={doc.type}
                pdf={pdf}
                page={pages[i]}
                imgUrl={imgUrl}
                ann={anns[i] ?? emptyAnn(id, i)}
                inkTool={inkTool}
                tool={tool}
                ink={ink}
                penOnly={settings.penOnly}
                scrollEl={() => mainRef.current}
                flash={flash === i}
                openNote={openNote}
                setOpenNote={setOpenNote}
                {...pageHandlers(i)}
              />
              {notesAfter(i).map((ins) => renderNote(ins))}
              </Fragment>
            ))}
          </div>
        )}

        <div className="no-print" style={{ position: "fixed", right: 18, bottom: 18, zIndex: 16 }}>
          <div className="toolbar" style={{ padding: 4 }}>
            <button className="btn icon small ghost" onClick={() => goTo(Math.max(0, curPage - 1))} aria-label="Trang trước"><ChevronUp size={18} /></button>
            <PageJump cur={curPage} total={pageCount} onGo={goTo} />
            <button className="btn icon small ghost" onClick={() => goTo(Math.min(pageCount - 1, curPage + 1))} aria-label="Trang sau"><ChevronDown size={18} /></button>
          </div>
        </div>
      </div>

      <Modal open={inserting} onClose={() => setInserting(false)} title="Thêm trang ghi chú" actions={<button className="btn" onClick={() => setInserting(false)}>Hủy</button>}>
        {insertAnchor ? (
          <p className="small" style={{ marginTop: 0 }}>Trang mới sẽ nằm ngay sau trang ghi chú bạn vừa chọn. <button className="btn small ghost" onClick={() => setInsertAnchor(null)}>Chọn vị trí khác</button></p>
        ) : (
          <div className="col" style={{ gap: 10, marginBottom: 14 }}>
            <div className="row wrap" style={{ gap: 8, alignItems: "center" }}>
              <div className="seg">
                <button className={insertSide === "before" ? "on" : ""} onClick={() => setInsertSide("before")}>Trước</button>
                <button className={insertSide === "after" ? "on" : ""} onClick={() => setInsertSide("after")}>Sau</button>
              </div>
              <span>trang</span>
              <input className="input" style={{ width: 76, minHeight: 40, textAlign: "center", fontSize: 16 }} inputMode="numeric" value={insertAt}
                onChange={(e) => setInsertAt(e.target.value.replace(/[^0-9]/g, ""))} aria-label="Số trang" />
              <span className="small muted">/ {pageCount}</span>
            </div>
            <div className="row wrap" style={{ gap: 6 }}>
              <button className="btn small ghost" onClick={() => { setInsertSide("before"); setInsertAt("1"); }}>Đầu tài liệu</button>
              <button className="btn small ghost" onClick={() => { setInsertSide("after"); setInsertAt(String(curPage + 1)); }}>Sau trang đang xem ({curPage + 1})</button>
              <button className="btn small ghost" onClick={() => { setInsertSide("after"); setInsertAt(String(pageCount)); }}>Cuối tài liệu</button>
            </div>
            <p className="tiny muted" style={{ margin: 0 }}>Trang mới nằm {insertSide === "before" ? "ngay trước" : "ngay sau"} trang {Math.min(Math.max(1, parseInt(insertAt, 10) || 1), pageCount)}.</p>
          </div>
        )}
        <TemplateGrid onPick={addInsert} />
        <p className="tiny muted" style={{ marginBottom: 0 }}>Khoảng cách dòng kẻ chỉnh trong Sổ tay hoặc Cài đặt → Sổ tay & bút. Tệp gốc không bị thay đổi.</p>
      </Modal>

      {sel && tool === "select" && (
        <div className="sel-pop" style={{ left: sel.x, top: sel.y, transform: "translateX(-50%)" }} onMouseDown={(e) => e.preventDefault()}>
          {HL_COLORS.slice(0, 4).map((c) => (
            <button key={c} onClick={() => addMark("highlight", c)} aria-label="Tô sáng"><span className="swatch" style={{ background: c, width: 20, height: 20, borderWidth: 1 }} /></button>
          ))}
          <button onClick={() => addMark("underline", "#a35d44")}><Underline size={16} /> Gạch</button>
          <button onClick={() => { navigator.clipboard?.writeText(sel.text); setSel(null); }}><Copy size={15} /></button>
          <button onClick={() => askAI(sel.text)}><GraduationCap size={16} /> Hỏi AI</button>
        </div>
      )}
    </div>
  );
}

function ToolBtn({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return <button className={`btn icon small ${on ? "on" : "ghost"}`} onClick={onClick} aria-label={label} title={label} aria-pressed={on}>{children}</button>;
}

function PageJump({ cur, total, onGo }: { cur: number; total: number; onGo: (p: number) => void }) {
  const [v, setV] = useState<string | null>(null);
  return (
    <span className="row tiny" style={{ gap: 4 }}>
      <input className="input" style={{ width: 52, minHeight: 34, padding: "0 6px", textAlign: "center", fontSize: 16 }} inputMode="numeric"
        value={v ?? String(cur + 1)} onFocus={() => setV(String(cur + 1))} onChange={(e) => setV(e.target.value)}
        onBlur={() => setV(null)} onKeyDown={(e) => { if (e.key === "Enter") { const n = parseInt(v || "", 10); if (n >= 1 && n <= total) onGo(n - 1); (e.target as HTMLInputElement).blur(); } }} />
      <span className="muted">/ {total}</span>
    </span>
  );
}

function DownloadOriginal({ docId, name }: { docId: string; name: string }) {
  return (
    <button className="btn" onClick={async () => {
      const f = await db.files.get(docId);
      if (!f) return;
      const url = URL.createObjectURL(f.blob);
      const a = document.createElement("a");
      a.href = url; a.download = (f.blob as File).name || name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }}><Download size={16} /> Tải tệp gốc</button>
  );
}

function highlightTerm(text: string, term: string) {
  const t = term.trim();
  if (!t) return text;
  const parts = text.split(new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"));
  return parts.map((p, i) => (p.toLowerCase() === t.toLowerCase() ? <mark key={i} style={{ background: "rgba(197,166,109,.45)" }}>{p}</mark> : p));
}

function mergeRects(rects: TextMark["rects"]) {
  // merge rects on the same line to avoid stripes
  const sorted = rects.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const out: TextMark["rects"] = [];
  for (const r of sorted) {
    const l = out[out.length - 1];
    if (l && Math.abs(l.y - r.y) < l.h * 0.5 && r.x <= l.x + l.w + 0.01) {
      const right = Math.max(l.x + l.w, r.x + r.w);
      l.x = Math.min(l.x, r.x); l.w = right - l.x; l.h = Math.max(l.h, r.h);
    } else out.push({ ...r });
  }
  return out.map((r) => ({ x: +r.x.toFixed(4), y: +r.y.toFixed(4), w: +r.w.toFixed(4), h: +r.h.toFixed(4) }));
}

// ------------------------------------------------------------------
interface PVProps {
  index: number; W: number; ratio: number; docType: string; pdf: PDFDoc | null; page?: DocPage; imgUrl: string | null;
  ann: PageAnnotations; inkTool: InkTool; tool: Tool; ink: { color: string; size: number; opacity: number }; penOnly: boolean;
  /** Set for an inserted note page. */
  template?: TemplateKind; lineGap?: number; onRemove?: () => void; onInsertAfter?: () => void;
  scrollEl: () => HTMLElement | null; flash: boolean; openNote: string | null; setOpenNote: (id: string | null) => void;
  onStrokes: (s: Stroke[]) => void; onAddNote: (x: number, y: number) => void;
  onNote: (id: string, patch: Partial<StickyNote>) => void; onDeleteNote: (id: string) => void; onDeleteMark: (id: string) => void;
  onBoxes: (b: TextBox[]) => void; editingBox: string | null; setEditingBox: (id: string | null) => void;
  onStickies: (list: StickyNote[], fx?: StickyEffect) => void;
}

function PageView(p: PVProps) {
  const { settings: st } = useSettings();
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const htmlRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [htmlH, setHtmlH] = useState(1131);
  const isHtml = p.docType === "docx" || p.docType === "pptx" || p.docType === "txt";
  const H = isHtml ? Math.round((Math.max(htmlH, 1131) / 800) * p.W) : Math.round(p.W * p.ratio);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // render PDF page
  useEffect(() => {
    if (p.docType !== "pdf" || !p.pdf) return;
    if (!visible) {
      // free memory for pages far away (iPad Safari slows down with many big canvases)
      const c = canvasRef.current;
      if (c && c.width) { c.width = 0; c.height = 0; }
      if (textRef.current) textRef.current.innerHTML = "";
      return;
    }
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    const t = setTimeout(async () => {
      try {
        const page = await p.pdf!.getPage(p.index + 1);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const scale = p.W / base.width;
        const vp = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(12_000_000 / (vp.width * vp.height)));
        const c = canvasRef.current!;
        const off = document.createElement("canvas");
        off.width = Math.floor(vp.width * dpr);
        off.height = Math.floor(vp.height * dpr);
        const r = page.render({ canvas: off, canvasContext: off.getContext("2d")!, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
        task = r;
        await r.promise;
        if (cancelled) return;
        c.width = off.width; c.height = off.height;
        c.getContext("2d")!.drawImage(off, 0, 0);
        // text layer for selection
        const pdfjs = await getPdfjs();
        const tl = textRef.current!;
        tl.innerHTML = "";
        tl.style.setProperty("--total-scale-factor", String(scale));
        tl.style.setProperty("--scale-factor", String(scale));
        const layer = new pdfjs.TextLayer({ textContentSource: await page.getTextContent(), container: tl, viewport: vp });
        await layer.render();
      } catch { /* render cancelled */ }
    }, 60);
    return () => { cancelled = true; clearTimeout(t); task?.cancel(); };
  }, [p.pdf, p.index, p.W, visible, p.docType]);

  useEffect(() => {
    if (!isHtml || !htmlRef.current) return;
    setHtmlH(htmlRef.current.offsetHeight);
  }, [isHtml, p.page?.html]);

  const k = p.W / 800;
  return (
    <div ref={boxRef} className="page-box" data-page={p.template ? undefined : p.index} data-vpage={p.template ? p.index : undefined}
      style={{ width: p.W, height: H, outline: p.flash ? "3px solid var(--gold)" : undefined, transition: "outline .3s" }}>
      {p.template && (
        <div style={{ position: "absolute", top: 0, left: 0, width: 800, height: H / k, transform: `scale(${k})`, transformOrigin: "0 0", pointerEvents: "none" }}>
          <PaperBg kind={p.template} h={H / k} gap={p.lineGap} />
        </div>
      )}
      {p.template && p.onRemove && (
        <div className="row no-print" style={{ position: "absolute", top: 6, right: 6, zIndex: 8, gap: 2 }}>
          {p.onInsertAfter && <button className="btn icon small ghost" onClick={p.onInsertAfter} aria-label="Thêm trang sau trang này" title="Thêm trang sau trang này"><FilePlus size={15} /></button>}
          <button className="btn icon small ghost" onClick={p.onRemove} aria-label="Xóa trang ghi chú" title="Xóa trang ghi chú"><Trash2 size={15} /></button>
        </div>
      )}
      {p.docType === "pdf" && <canvas ref={canvasRef} className="pdf" />}
      {p.docType === "pdf" && <div ref={textRef} className="textLayer" style={{ pointerEvents: p.tool === "select" ? "auto" : "none" }} />}
      {p.docType === "image" && p.imgUrl && <img src={p.imgUrl} alt="" style={{ width: "100%", height: "100%", display: "block", objectFit: "contain" }} draggable={false} />}
      {isHtml && visible && (
        <div ref={htmlRef} className={`html-page ${p.docType === "pptx" ? "slide" : ""} ${p.docType === "txt" ? "txt" : ""}`}
          style={{ transform: `scale(${k})`, userSelect: p.tool === "select" ? "text" : "none" }}
          dangerouslySetInnerHTML={{ __html: p.page?.html ?? "" }} />
      )}
      {isHtml && !visible && <div ref={htmlRef} style={{ position: "absolute", visibility: "hidden", height: htmlH }} />}

      <div className="marks-layer">
        {p.ann.marks.map((m) => m.rects.map((r, i) => (
          m.style === "highlight"
            ? <div key={m.id + i} className="m-hl" style={{ left: r.x * p.W, top: r.y * p.W, width: r.w * p.W, height: r.h * p.W, background: m.color, opacity: 0.55 }} />
            : <div key={m.id + i} className="m-ul" style={{ left: r.x * p.W, top: (r.y + r.h) * p.W - 2, width: r.w * p.W, background: m.color }} />
        )))}
      </div>

      <InkLayer
        width={p.W} height={H} strokes={p.ann.strokes} tool={p.inkTool}
        color={p.ink.color} size={p.ink.size} opacity={p.ink.opacity}
        penOnly={p.penOnly} onChange={p.onStrokes} scrollEl={p.scrollEl}
        tapMode={p.tool === "sticky" || p.tool === "comment" || p.tool === "text"} onTap={p.onAddNote}
        eraserRadius={ERASER_SIZES[st.eraserSize]?.r} eraserMode={st.eraserMode}
        visible={visible}
      />

      <TextBoxLayer boxes={p.ann.boxes ?? []} unit={p.W} screenW={p.W} interactive={p.tool === "text" || p.tool === "select"}
        editing={p.editingBox} setEditing={p.setEditingBox} onChange={p.onBoxes} />

      {p.tool === "eraser" && p.ann.marks.map((m) => m.rects[0] && (
        <button key={m.id} className="btn icon small" style={{ position: "absolute", zIndex: 8, left: m.rects[0].x * p.W - 18, top: m.rects[0].y * p.W - 18, width: 30, minHeight: 30, borderRadius: 15 }}
          onClick={() => p.onDeleteMark(m.id)} aria-label="Xóa tô sáng"><X size={14} /></button>
      ))}

      <StickyLayer notes={p.ann.notes} unit={p.W} screenW={p.W} interactive={p.tool === "select" || p.tool === "sticky" || p.tool === "text"}
        onChange={p.onStickies} confirmDelete={(n) => !p.ann.strokes.some((st) => onNote(st, { x: n.x, y: n.y, w: n.w ?? STICKY_W, h: n.h ?? STICKY_W })) || confirm("Xóa giấy nhớ này cùng chữ viết tay trên nó?")} />
      {p.ann.notes.filter((n) => n.kind === "comment").map((n) => (
        <div key={n.id}>
          <button className="sticky" style={{ left: n.x * p.W, top: n.y * p.W, background: n.color }} onClick={() => p.setOpenNote(p.openNote === n.id ? null : n.id)} aria-label="Mở ghi chú">
            {n.kind === "comment" ? <MessageSquare size={15} /> : <StickyIcon size={15} />}
          </button>
          {p.openNote === n.id && (
            <div className="sticky-pop" style={{ left: Math.min(n.x * p.W + 20, p.W - 270), top: n.y * p.W + 18 }}>
              <textarea autoFocus value={n.text} placeholder={n.kind === "comment" ? "Viết bình luận…" : "Viết ghi chú…"} onChange={(e) => p.onNote(n.id, { text: e.target.value })} />
              <div className="row between">
                <div className="row" style={{ gap: 6 }}>
                  {NOTE_COLORS.map((c) => <button key={c} className={`swatch ${n.color === c ? "on" : ""}`} style={{ background: c, width: 22, height: 22 }} onClick={() => p.onNote(n.id, { color: c })} aria-label="Màu" />)}
                </div>
                <div className="row" style={{ gap: 2 }}>
                  <button className="btn icon small ghost" onClick={() => { p.onDeleteNote(n.id); p.setOpenNote(null); }} aria-label="Xóa ghi chú"><Trash2 size={15} /></button>
                  <button className="btn small ghost" onClick={() => p.setOpenNote(null)}>Xong</button>
                </div>
              </div>
            </div>
          )}
        </div>
      ))}
      <div className="page-num">{p.template ? "Ghi chú" : p.index + 1}</div>
    </div>
  );
}
