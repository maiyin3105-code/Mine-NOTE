"use client";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import { generateHTML } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { TextStyle, Color, FontSize } from "@tiptap/extension-text-style";
import Image from "@tiptap/extension-image";
import { Table, TableRow, TableCell, TableHeader } from "@tiptap/extension-table";
import Placeholder from "@tiptap/extension-placeholder";
import TextAlign from "@tiptap/extension-text-align";
import {
  Plus, Keyboard, PenLine, Undo2, Redo2, Bold, Italic, Underline as UIcon, Heading1, Heading2, Heading3,
  List, ListOrdered, Quote, Table as TableIcon, ImagePlus, Highlighter as Hl, Copy, Trash2, Pencil, ChevronUp, ChevronDown,
  PanelLeft, Search, StickyNote as StickyIcon, ZoomIn, ZoomOut, Maximize2, Minimize2, Download, X, Rows3, Columns3, Strikethrough, AlignLeft, AlignCenter,
  MousePointer2, Type, Baseline,
} from "lucide-react";
import { db } from "@/lib/db";
import { addPage, duplicatePage, renumber, setPageMeta, PAGE_META_EVENT, type PageMetaPatch, TEMPLATES, PAPER_W } from "@/lib/notebooks";
import type { NotebookPage, PageImage, PageTable, Stroke, TemplateKind, TextBox } from "@/lib/types";
import ObjectLayer, { newTable, readImage } from "@/components/ObjectLayer";
import { exportNotebook, pageLabel } from "@/lib/exportNotebook";
import { ColorChip, SpectrumButton } from "@/components/ColorPicker";
import TextBoxLayer, { focusBox } from "@/components/TextBoxLayer";
import StickyLayer, { onNote, STICKY_COLORS, STICKY_W, type StickyEffect } from "@/components/StickyLayer";
import { flushSync } from "react-dom";
import type { StickyNote } from "@/lib/types";
import { uid } from "@/lib/db";
import { ERASER_SIZES } from "@/components/InkLayer";
import InkLayer, { inkBusy, type InkTool } from "@/components/InkLayer";
import InkToolbar, { inkProps, useBrushes } from "@/components/InkToolbar";
import PaperBg, { LINE_GAPS, TemplateGrid } from "@/components/PaperBg";
import { usePageTitle, useFocusMode } from "@/components/AppShell";
import { useSettings } from "@/lib/settings";
import { Modal } from "@/components/ui";

const baseExtensions = () => [
  StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
  Highlight.configure({ multicolor: true }),
  TextStyle, Color, FontSize,
  Image.configure({ allowBase64: true }),
  Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
  TextAlign.configure({ types: ["heading", "paragraph"] }),
];

function pageHtml(p: NotebookPage) {
  if (!p.content) return "";
  if (typeof p.content === "string") return p.content;
  try { return generateHTML(p.content as Parameters<typeof generateHTML>[0], baseExtensions()); } catch { return `<pre>${p.text}</pre>`; }
}


export default function NotebookPageView() {
  const { id } = useParams<{ id: string }>();
  const nb = useLiveQuery(() => db.notebooks.get(id), [id]);
  // The page list only needs names and order. Reading every page in full (all handwriting and pictures)
  // after each save made the app slower and slower as the notebook filled up, so the list is loaded
  // on its own and refreshed only when pages are added, removed, moved or renamed.
  const pageKeys = useLiveQuery(async () => (await db.pages.where("notebookId").equals(id).primaryKeys()).join(","), [id]);
  const [metaTick, setMetaTick] = useState(0);
  const refresh = () => setMetaTick((n) => n + 1);
  const [loaded, setPages] = useState<PageMeta[] | undefined>(undefined);
  // while another notebook is opening, don't show the previous notebook's pages
  const pages = loaded && (loaded.length === 0 || loaded[0].notebookId === id) ? loaded : undefined;
  useEffect(() => {
    if (pageKeys === undefined) return;
    let on = true;
    db.pages.where("notebookId").equals(id).sortBy("order").then((list) => {
      if (on) setPages(list.map(({ id, notebookId, order, title, template }) => ({ id, notebookId, order, title, template })));
    });
    return () => { on = false; };
  }, [id, pageKeys, metaTick]);
  usePageTitle(nb?.title);
  const { focus, setFocus } = useFocusMode();
  const [cur, setCur] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(true);
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<PageMeta | null>(null);
  const [picking, setPicking] = useState(false);
  const [placeAt, setPlaceAt] = useState<"after" | "before" | "end">("after");
  const [exporting, setExporting] = useState(false);
  const { settings } = useSettings();

  useEffect(() => {
    if (!nb) return;
    db.notebooks.update(nb.id, { lastOpenedAt: Date.now() });
    db.kv.get(`nb-last:${nb.id}`).then((r) => r?.value && setCur((c) => c ?? (r.value as string)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nb?.id]);
  useEffect(() => {
    if (!pages?.length) return;
    if (!cur || !pages.some((p) => p.id === cur)) setCur(pages[0].id);
  }, [pages, cur]);
  useEffect(() => { if (cur) db.kv.put({ key: `nb-last:${id}`, value: cur }); }, [cur, id]);
  useEffect(() => { if (window.innerWidth < 1024) setListOpen(false); }, []);

  // search reads the pages only while something is typed in the search box
  const [hits, setHits] = useState<Set<string> | null>(null);
  useEffect(() => {
    const t = q.trim().toLowerCase();
    if (!t) { setHits(null); return; }
    let on = true;
    const timer = window.setTimeout(async () => {
      flushEditors();
      const found = new Set<string>();
      await db.pages.where("notebookId").equals(id).each((p) => {
        if (p.title.toLowerCase().includes(t) || (p.text ?? "").toLowerCase().includes(t)) found.add(p.id);
      });
      if (on) setHits(found);
    }, 250);
    return () => { on = false; window.clearTimeout(timer); };
  }, [q, id]);
  const filtered = useMemo(() => (!pages ? [] : hits ? pages.filter((p) => hits.has(p.id)) : pages), [pages, hits]);

  // hooks must all run before the early returns below
  const toggleList = useCallback(() => setListOpen((v) => !v), []);
  const openPicker = useCallback(() => setPicking(true), []);
  if (nb === undefined || pages === undefined) return <div className="content"><span className="spinner" /></div>;
  if (nb === null) return <div className="content"><div className="empty" style={{ marginTop: 30 }}><h3>Không tìm thấy sổ tay</h3></div></div>;
  const page = pages.find((p) => p.id === cur) ?? pages[0];

  const newPage = () => setPicking(true);
  const createPage = async (t: TemplateKind) => {
    setPicking(false);
    const last = pages[pages.length - 1]?.order ?? 0;
    const after = !page || placeAt === "end" ? last : placeAt === "before" ? page.order - 1 : page.order;
    const p = await addPage(nb.id, t, undefined, undefined, after);
    setCur(p.id);
    refresh();
  };
  const move = async (p: PageMeta, dir: -1 | 1) => {
    const i = pages.findIndex((x) => x.id === p.id);
    const j = i + dir;
    if (j < 0 || j >= pages.length) return;
    await setPageMeta(p.id, { order: pages[j].order });
    await setPageMeta(pages[j].id, { order: p.order });
    await renumber(nb.id);
    refresh();
  };
  const remove = async (p: PageMeta) => {
    if (pages.length === 1) { alert("Sổ tay cần ít nhất một trang."); return; }
    if (!confirm(`Xóa trang “${pageLabel(p, pages.indexOf(p))}”?`)) return;
    await db.pages.delete(p.id);
    await renumber(nb.id);
    refresh();
  };
  const duplicate = async (p: PageMeta) => {
    flushEditors();
    const full = await db.pages.get(p.id);
    if (!full) return;
    const copy = await duplicatePage(full);
    setCur(copy.id);
    refresh();
  };
  const exportAll = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      flushEditors();
      const full = await db.pages.where("notebookId").equals(id).sortBy("order");
      await exportNotebook(nb, full, settings.lineGap, pageHtml);
    }
    catch (e) { console.error(e); alert("Chưa xuất được sổ. Bạn thử lại nhé."); }
    finally { setExporting(false); }
  };

  return (
    <div className="nb-wrap">
      {listOpen && (
        <aside className="nb-pages open">
          <div className="row between" style={{ marginBottom: 8 }}>
            <span className="eyebrow">Trang · {pages.length}</span>
            <div className="row" style={{ gap: 2 }}>
              <button className="btn icon small ghost" onClick={newPage} aria-label="Thêm trang" title="Thêm trang"><Plus size={18} /></button>
              <button className="btn icon small ghost" onClick={() => setListOpen(false)} aria-label="Đóng"><X size={16} /></button>
            </div>
          </div>
          <div style={{ position: "relative", marginBottom: 8 }}>
            <Search size={15} style={{ position: "absolute", left: 10, top: 14, color: "var(--ink-mute)" }} />
            <input className="input" style={{ paddingLeft: 32, minHeight: 40, fontSize: 16 }} placeholder="Tìm trong sổ…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {filtered.map((p) => (
            <div key={p.id} className={`pg ${p.id === page?.id ? "on" : ""}`} onClick={() => setCur(p.id)}>
              <span className="tiny muted" style={{ width: 18 }}>{pages.indexOf(p) + 1}</span>
              <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pageLabel(p, pages.indexOf(p))}</span>
            </div>
          ))}
          {q && filtered.length === 0 && <p className="small muted">Không có trang nào khớp.</p>}
          {page && (
            <div className="col" style={{ gap: 4, marginTop: 14, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
              <span className="eyebrow">Trang hiện tại</span>
              <button className="btn small ghost" style={{ justifyContent: "flex-start" }} onClick={() => setRenaming(page)}><Pencil size={15} /> Đổi tên</button>
              <button className="btn small ghost" style={{ justifyContent: "flex-start" }} onClick={() => duplicate(page)}><Copy size={15} /> Nhân bản</button>
              <div className="row" style={{ gap: 2 }}>
                <button className="btn small ghost grow" onClick={() => move(page, -1)}><ChevronUp size={15} /> Lên</button>
                <button className="btn small ghost grow" onClick={() => move(page, 1)}><ChevronDown size={15} /> Xuống</button>
              </div>
              <button className="btn small ghost danger" style={{ justifyContent: "flex-start", borderColor: "transparent" }} onClick={() => remove(page)}><Trash2 size={15} /> Xóa trang</button>
              <button className="btn small ghost" style={{ justifyContent: "flex-start" }} onClick={exportAll} disabled={exporting}><Download size={15} /> {exporting ? "Đang xuất…" : "Xuất sổ (HTML)"}</button>
            </div>
          )}
        </aside>
      )}
      <div className="nb-main" id="nb-main">
        {page && (
          <PageLoader key={page.id} id={page.id} listOpen={listOpen} toggleList={toggleList} focus={focus} setFocus={setFocus} onNewPage={openPicker} />
        )}
      </div>
      <RenameModal page={renaming} onClose={() => { setRenaming(null); refresh(); }} />
      <Modal open={picking} onClose={() => setPicking(false)} title="Thêm trang mới" actions={<button className="btn" onClick={() => setPicking(false)}>Hủy</button>}>
        <div className="seg" style={{ marginBottom: 14 }}>
          <button className={placeAt === "before" ? "on" : ""} onClick={() => setPlaceAt("before")}>Trước trang {page ? pages.indexOf(page) + 1 : 1}</button>
          <button className={placeAt === "after" ? "on" : ""} onClick={() => setPlaceAt("after")}>Sau trang {page ? pages.indexOf(page) + 1 : 1}</button>
          <button className={placeAt === "end" ? "on" : ""} onClick={() => setPlaceAt("end")}>Cuối sổ</button>
        </div>
        <TemplateGrid value={page?.template ?? nb.template} onPick={createPage} />
        <p className="tiny muted" style={{ marginBottom: 0 }}>Muốn chèn chỗ khác: chọn trang đó trong danh sách bên trái trước.</p>
      </Modal>
    </div>
  );
}

function RenameModal({ page, onClose }: { page: PageMeta | null; onClose: () => void }) {
  const [v, setV] = useState("");
  const [k, setK] = useState<string | null>(null);
  if ((page?.id ?? null) !== k) { setK(page?.id ?? null); setV(page?.title ?? ""); }
  const save = async () => { if (page) await setPageMeta(page.id, { title: v.trim() || page.title }); onClose(); };
  return (
    <Modal open={!!page} onClose={onClose} title="Đổi tên trang" actions={<><button className="btn" onClick={onClose}>Hủy</button><button className="btn primary" onClick={save}>Lưu</button></>}>
      <input className="input" autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
    </Modal>
  );
}

type PageMeta = Pick<NotebookPage, "id" | "notebookId" | "order" | "title" | "template">;

/** Asks the open page to save what is still waiting (used before export, search and copying a page). */
const FLUSH_EVENT = "mine-note:flush";
/** How many handwriting steps can be undone; older ones are dropped so memory stays flat. */
const UNDO_MAX = 60;
function flushEditors() { window.dispatchEvent(new Event(FLUSH_EVENT)); }

/** Loads the newest copy of one page from the device before showing it. */
const PageLoader = memo(function PageLoader({ id, ...rest }: { id: string; listOpen: boolean; toggleList: () => void; focus: boolean; setFocus: (v: boolean) => void; onNewPage: () => void }) {
  const [page, setPage] = useState<NotebookPage | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    db.pages.get(id).then((p) => { if (on) setPage(p ?? null); });
    return () => { on = false; };
  }, [id]);
  if (page === undefined) return <div className="content"><span className="spinner" /></div>;
  if (page === null) return null;
  return <PageEditor page={page} {...rest} />;
});

/** A function whose identity never changes but always runs the newest version (keeps memoised layers from redrawing). */
function useStable<A extends unknown[], R>(fn: (...a: A) => R) {
  const r = useRef(fn);
  r.current = fn;
  return useCallback((...a: A) => r.current(...a), []);
}

function PageEditor({ page, listOpen, toggleList, focus, setFocus, onNewPage }: {
  page: NotebookPage; listOpen: boolean; toggleList: () => void; focus: boolean; setFocus: (v: boolean) => void; onNewPage: () => void;
}) {
  const { settings } = useSettings();
  const { update } = useSettings();
  const brushes = useBrushes();
  const [mode, setMode] = useState<"type" | "write">(page.strokes.length && !page.text ? "write" : "type");
  const [tool, setTool] = useState<InkTool>("pen");
  const [strokes, setStrokes] = useState<Stroke[]>(page.strokes);
  const [boxes, setBoxesState] = useState<TextBox[]>(page.boxes ?? []);
  const [editingBox, setEditingBox] = useState<string | null>(null);
  const [notes, setNotesState] = useState<StickyNote[]>(page.notes ?? []);
  const [images, setImagesState] = useState<PageImage[]>(page.images ?? []);
  const [tables, setTablesState] = useState<PageTable[]>(page.tables ?? []);
  const [selObj, setSelObjState] = useState<string | null>(null);
  const [objBottom, setObjBottom] = useState(0);
  /** Where the next picture / table goes: just below what was written or typed last (normalised by page width). */
  const anchor = useRef<{ x: number; y: number } | null>(null);
  const deselectedAt = useRef(0);
  const paperRef = useRef<HTMLDivElement>(null);
  const [minH, setMinH] = useState(page.height);
  const [contentH, setContentH] = useState(page.height);
  const [stageW, setStageW] = useState(800);
  const [zoom, setZoom] = useState(1);
  const [template, setTemplate] = useState<TemplateKind>(page.template);
  const [cue, setCue] = useState(page.cornellCue ?? "");
  const [sum, setSum] = useState(page.cornellSummary ?? "");
  const [saved, setSaved] = useState(true);
  const undo = useRef<Stroke[][]>([]);
  const redo = useRef<Stroke[][]>([]);
  const [, force] = useState(0);
  const textRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const saveT = useRef<number | undefined>(undefined);
  const pending = useRef<Partial<NotebookPage>>({});
  const imgInput = useRef<HTMLInputElement>(null);

  /** The whole page as it should be stored. Saving writes it in one go: reading the old copy back first
   *  (with every stroke and picture) on each save got slower and slower as the page filled up. */
  const rec = useRef<NotebookPage>(page);
  const nbTouched = useRef(0);
  const flush = (final?: unknown) => {
    window.clearTimeout(saveT.current);
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length) {
      const now = Date.now();
      const r = (rec.current = { ...rec.current, ...patch, updatedAt: now });
      // a page deleted in the meantime must not come back
      db.transaction("rw", db.pages, async () => { if (await db.pages.where(":id").equals(r.id).count()) await db.pages.put(r); }).catch((err) => console.error(err));
      // the notebook's "last edited" time: not on every stroke, it makes the whole screen redraw
      if (final === true || now - nbTouched.current > 20000) { nbTouched.current = now; db.notebooks.update(page.notebookId, { updatedAt: now }); }
    }
    setSaved(true);
  };
  const queue = (patch: Partial<NotebookPage>) => {
    pending.current = { ...pending.current, ...patch };
    setSaved(false);
    window.clearTimeout(saveT.current);
    saveT.current = window.setTimeout(flushWhenIdle, 1500);
  };
  /** Saving copies the whole page, which can make the pen stutter on a full page; wait for a pause in writing. */
  const flushWhenIdle = () => {
    if (inkBusy()) { saveT.current = window.setTimeout(flushWhenIdle, 500); return; }
    flush();
  };
  useEffect(() => {
    const onHide = () => flush(true);
    const onFlush = () => flush();
    const onMeta = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; patch: PageMetaPatch }>).detail;
      if (d?.id === page.id) rec.current = { ...rec.current, ...d.patch };
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener(FLUSH_EVENT, onFlush);
    window.addEventListener(PAGE_META_EVENT, onMeta);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener(FLUSH_EVENT, onFlush);
      window.removeEventListener(PAGE_META_EVENT, onMeta);
      flush(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      ...baseExtensions(),
      Placeholder.configure({ placeholder: "Bắt đầu ghi chép… hoặc chạm vào chỗ trống bất kỳ trên trang để gõ ở đó" }),
    ],
    content: (page.content as object | string) || "",
    editorProps: { attributes: { class: "nb-editor", spellcheck: "true" } },
    onUpdate: ({ editor }) => queue({ content: editor.getJSON(), text: editor.getText({ blockSeparator: "\n" }) }),
  });

  // In handwriting mode the typed text must not react to a resting palm (keyboard, selection).
  useEffect(() => { editor?.setEditable(mode === "type", false); }, [editor, mode]);

  // measure stage & content
  useEffect(() => {
    const el = document.getElementById("nb-main");
    if (!el) return;
    const ro = new ResizeObserver(() => setStageW(el.clientWidth));
    ro.observe(el);
    setStageW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setContentH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [editor]);

  const k = Math.min(1.3, Math.max(0.4, (stageW - 32) / PAPER_W)) * zoom;
  const H = Math.max(minH, contentH + (template === "cornell" ? 190 : 0), objBottom ? objBottom + 120 : 0);

  const setInk = (s: Stroke[]) => {
    // remember where the pen was last, so a picture inserted next lands right there
    if (s.length > strokes.length) {
      const last = s[s.length - 1];
      if (last?.points.length) {
        let minX = 1, maxY = 0;
        for (const q of last.points) { if (q.x < minX) minX = q.x; if (q.y > maxY) maxY = q.y; }
        anchor.current = { x: Math.max(0.03, minX), y: maxY + 0.02 };
      }
    }
    undo.current.push(strokes);
    if (undo.current.length > UNDO_MAX) undo.current.splice(0, undo.current.length - UNDO_MAX);
    redo.current = [];
    setStrokes(s);
    queue({ strokes: s });
    force((n) => n + 1);
  };
  const inkUndo = () => { const p = undo.current.pop(); if (!p) return; redo.current.push(strokes); setStrokes(p); queue({ strokes: p }); force((n) => n + 1); };
  const inkRedo = () => { const p = redo.current.pop(); if (!p) return; undo.current.push(strokes); if (undo.current.length > UNDO_MAX) undo.current.shift(); setStrokes(p); queue({ strokes: p }); force((n) => n + 1); };

  const setBoxes = (b: TextBox[]) => { setBoxesState(b); queue({ boxes: b }); };
  const addBox = (x: number, y: number) => {
    const tb = settings.textBox ?? { size: 20, color: settings.penColors[0] };
    const b: TextBox = { id: uid(), x: +x.toFixed(4), y: +Math.max(0, y - (tb.size / 800) * 0.75).toFixed(4), w: +Math.max(0.15, Math.min(0.6, 0.96 - x)).toFixed(4), text: "", size: tb.size, color: tb.color };
    anchor.current = { x: b.x, y: b.y + (tb.size * 1.6) / 800 };
    // render the box right away and focus it inside the same tap, so the iPad keyboard opens
    flushSync(() => { setBoxesState((prev) => [...prev, b]); setEditingBox(b.id); });
    focusBox(b.id);
  };
  const setNotes = (list: StickyNote[], fx?: StickyEffect) => {
    setNotesState(list);
    queue({ notes: list });
    if (fx?.kind === "move") setInk(strokes.map((st) => (onNote(st, fx.rect) ? { ...st, points: st.points.map((q) => ({ ...q, x: +(q.x + fx.dx).toFixed(4), y: +(q.y + fx.dy).toFixed(4) })) } : st)));
    if (fx?.kind === "delete" && strokes.some((st) => onNote(st, fx.rect))) setInk(strokes.filter((st) => !onNote(st, fx.rect)));
  };
  const addSticky = (x: number, y: number) => {
    const n: StickyNote = { id: uid(), x: +Math.min(x, 1 - STICKY_W - 0.01).toFixed(4), y: +y.toFixed(4), text: "", color: STICKY_COLORS[notes.length % STICKY_COLORS.length], kind: "sticky", open: true, createdAt: Date.now() };
    flushSync(() => setNotes([...notes, n]));
    document.querySelector<HTMLTextAreaElement>(`[data-note="${n.id}"] textarea`)?.focus({ preventScroll: true });
  };
  /** Gõ phím: a tap on empty paper (not on typed text) starts a text box right there. */
  const paperTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mode !== "type") return;
    if (Date.now() - deselectedAt.current < 450) return; // that tap only put a picture or table down
    const t = e.target as HTMLElement;
    if (t.closest(".ProseMirror, .tb-box, .paper-note, .obj, textarea, input, button, .cornell-cue, .cornell-sum")) return;
    const r = e.currentTarget.getBoundingClientRect();
    addBox((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width);
  };

  const setSelObj = (id: string | null) => { if (!id) deselectedAt.current = Date.now(); setSelObjState(id); };
  const setImages = (l: PageImage[]) => { setImagesState(l); queue({ images: l }); };
  const setTables = (l: PageTable[]) => { setTablesState(l); queue({ tables: l }); };

  /** The spot where a new picture / table goes, in page units (x, y normalised by page width). */
  const placeSpot = (): { x: number; y: number; caret?: boolean } => {
    const paper = paperRef.current;
    const main = document.getElementById("nb-main");
    if (!paper || !main) return { x: 0.08, y: 0.08 };
    const pr = paper.getBoundingClientRect();
    const mr = main.getBoundingClientRect();
    const toPage = (cx: number, cy: number) => ({ x: (cx - pr.left) / pr.width, y: (cy - pr.top) / pr.width });
    const visTop = toPage(0, Math.max(mr.top, pr.top)).y;
    const visBottom = toPage(0, mr.bottom).y;
    // typing in the main text: right under the line with the caret, at the text's left margin
    if (mode === "type" && editor && editor.isFocused) {
      try {
        const c = editor.view.coordsAtPos(editor.state.selection.to);
        const left = editor.view.dom.getBoundingClientRect().left;
        const p = toPage(left, c.bottom);
        return { x: Math.min(Math.max(0.04, p.x), 0.6), y: p.y + 0.006, caret: true };
      } catch { /* fall through */ }
    }
    // just below what was written or typed last, if it is on screen
    const a = anchor.current;
    if (a && a.y > visTop - 0.02 && a.y < visBottom - 0.05) return { x: Math.min(Math.max(0.04, a.x), 0.6), y: a.y };
    // otherwise near the top of what is visible
    return { x: 0.08, y: Math.max(0.06, visTop + (visBottom - visTop) * 0.2) };
  };

  /** After placing something at the caret, leave empty lines under it so typing carries on below the picture / table. */
  const makeRoom = (fromY: number, toY: number) => {
    if (!editor) return;
    const lines = Math.max(1, Math.ceil(((toY - fromY) * PAPER_W) / settings.lineGap) + 1);
    const end = editor.state.selection.$to.end();
    editor.chain().focus().setTextSelection(end).insertContent(Array.from({ length: lines }, () => ({ type: "paragraph" }))).run();
  };

  /** Spot taken when the picture button is pressed (the file picker takes the focus away from the text). */
  const pendingSpot = useRef<ReturnType<typeof placeSpot> | null>(null);
  const pickImages = () => { pendingSpot.current = placeSpot(); imgInput.current?.click(); };

  const insertImages = async (files: File[]) => {
    const spot = pendingSpot.current ?? placeSpot();
    pendingSpot.current = null;
    let { x, y } = spot;
    const added: PageImage[] = [];
    for (const file of files) {
      try {
        const { src, ar } = await readImage(file);
        const w = +Math.min(0.42, 0.42 / ar, 0.96 - x).toFixed(4);
        added.push({ id: uid(), x: +x.toFixed(4), y: +y.toFixed(4), w: Math.max(0.12, w), ar, src, createdAt: Date.now() });
        // the next picture goes beside this one when it fits, otherwise below
        if (x + w * 2 + 0.02 < 0.97) x = x + w + 0.02;
        else { x = spot.x; y = y + Math.max(...added.filter((im) => Math.abs(im.y - y) < 1e-6).map((im) => im.w * im.ar)) + 0.02; }
      } catch { alert(`Không mở được ảnh “${file.name}”.`); }
    }
    if (!added.length) return;
    const bottom = Math.max(...added.map((im) => im.y + im.w * im.ar));
    anchor.current = { x: spot.x, y: bottom + 0.02 };
    setImages([...images, ...added]);
    if (spot.caret) makeRoom(spot.y, bottom + 0.01);
    if (mode === "write") setTool("select");
    setSelObjState(added[added.length - 1].id);
  };

  const insertTable = () => {
    const { x, y, caret } = placeSpot();
    const t = newTable(x, y);
    anchor.current = { x, y: y + 0.2 };
    setTables([...tables, t]);
    if (caret) makeRoom(y, y + 0.15); // a new 3×3 table is about 120px tall
    if (mode === "write") setTool("select");
    setSelObjState(t.id);
  };

  /** A text box at the spot where you are working (same as tapping empty paper). */
  const insertTextBox = () => {
    const { x, y } = placeSpot();
    addBox(Math.min(x, 0.8), y + 0.02);
  };

  const objectsLive = mode === "type" || tool === "select";
  // stable handlers, so a new stroke does not redraw pictures, tables, notes and text boxes
  const onSelObj = useStable(setSelObj);
  const onImages = useStable(setImages);
  const onTables = useStable(setTables);
  const onNotes = useStable(setNotes);
  const onBoxes = useStable(setBoxes);
  const confirmNoteDelete = useStable((n: StickyNote) => !strokes.some((st) => onNote(st, { x: n.x, y: n.y, w: n.w ?? STICKY_W, h: n.h ?? STICKY_W })) || confirm("Xóa giấy nhớ này cùng chữ viết tay trên nó?"));

  return (
    <div>
      <div className="tool-dock" style={{ paddingTop: 8 }}>
        <div className="toolbar" style={{ maxWidth: "100%" }}>
          <button className={`btn icon small ${listOpen ? "on" : "ghost"}`} onClick={toggleList} aria-label="Danh sách trang"><PanelLeft size={18} /></button>
          <span className="sep" />
          <div className="seg">
            <button className={mode === "type" ? "on" : ""} onClick={() => setMode("type")}><Keyboard size={15} style={{ verticalAlign: -3 }} /> Gõ phím</button>
            <button className={mode === "write" ? "on" : ""} onClick={() => setMode("write")}><PenLine size={15} style={{ verticalAlign: -3 }} /> Viết tay</button>
          </div>
          <span className="sep" />
          {mode === "type" ? <FormatBar editor={editor} onImage={pickImages} onTable={insertTable} onTextBox={insertTextBox} /> : (
            <>
              <InkToolbar tool={tool} setTool={setTool} brushes={brushes} />
              <button className={`btn icon small ${tool === "sticky" ? "on" : "ghost"}`} onClick={() => setTool("sticky")} aria-label="Giấy nhớ" title="Giấy nhớ: chạm vào trang để dán một tờ giấy nhớ"><StickyIcon size={18} /></button>
              <button className={`btn icon small ${tool === "select" ? "on" : "ghost"}`} onClick={() => setTool("select")} aria-label="Chọn & di chuyển" title="Chọn & di chuyển ảnh, bảng, hộp chữ" aria-pressed={tool === "select"}><MousePointer2 size={18} /></button>
              <button className="btn icon small ghost" onClick={pickImages} aria-label="Chèn ảnh" title="Chèn ảnh ngay chỗ đang viết (chọn được nhiều ảnh)"><ImagePlus size={18} /></button>
              <button className="btn icon small ghost" onClick={insertTable} aria-label="Chèn bảng" title="Chèn bảng số liệu ngay chỗ đang viết"><TableIcon size={18} /></button>
              <span className="sep" />
              <button className="btn icon small ghost" onClick={inkUndo} disabled={!undo.current.length} aria-label="Hoàn tác"><Undo2 size={18} /></button>
              <button className="btn icon small ghost" onClick={inkRedo} disabled={!redo.current.length} aria-label="Làm lại"><Redo2 size={18} /></button>
            </>
          )}
          <span className="sep" />
          <select className="select" style={{ width: 128, minHeight: 36, fontSize: 14 }} value={template} aria-label="Mẫu trang"
            onChange={(e) => { const t = e.target.value as TemplateKind; setTemplate(t); queue({ template: t }); }}>
            {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select className="select" style={{ width: 124, minHeight: 36, fontSize: 14 }} value={settings.lineGap} aria-label="Khoảng cách dòng kẻ" title="Khoảng cách dòng kẻ"
            onChange={(e) => update({ lineGap: Number(e.target.value) })}>
            {LINE_GAPS.map((g) => <option key={g.v} value={g.v}>Dòng {g.label.toLowerCase()}</option>)}
          </select>
          <button className="btn icon small ghost" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))} aria-label="Thu nhỏ"><ZoomOut size={17} /></button>
          <button className="btn icon small ghost" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(1)))} aria-label="Phóng to"><ZoomIn size={17} /></button>
          <button className={`btn icon small ${focus ? "on" : "ghost"}`} onClick={() => setFocus(!focus)} aria-label="Tập trung">{focus ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>
          <span className="tiny muted" style={{ padding: "0 6px", minWidth: 70 }}>{saved ? "Đã lưu ✓" : "Đang lưu…"}</span>
        </div>
      </div>
      <input ref={imgInput} type="file" accept="image/*" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) insertImages(fs); e.target.value = ""; }} />

      <div className="nb-stage" ref={stageRef}>
        <div style={{ width: PAPER_W * k, height: H * k, position: "relative" }}>
          <div ref={paperRef} className={`nb-paper ${template === "cornell" ? "cornell" : ""}`} style={{ height: H, transform: `scale(${k})`, ["--line-gap" as string]: `${settings.lineGap}px` }} onClick={paperTap}>
            <PaperBg kind={template} h={H} gap={settings.lineGap} />
            {template === "cornell" && (
              <>
                <div className="cornell-cue"><textarea value={cue} placeholder="Từ khóa, câu hỏi…" onChange={(e) => { setCue(e.target.value); queue({ cornellCue: e.target.value }); }} disabled={mode === "write"} /></div>
                <div className="cornell-sum"><textarea value={sum} placeholder="Tóm tắt trang này trong 2–3 câu…" onChange={(e) => { setSum(e.target.value); queue({ cornellSummary: e.target.value }); }} disabled={mode === "write"} /></div>
              </>
            )}
            <div className="nb-text" ref={textRef} style={{ paddingLeft: template === "study" ? 76 : undefined, minHeight: minH - (template === "cornell" ? 190 : 0) }}>
              <EditorContent editor={editor} />
            </div>
            <ObjectLayer images={images} tables={tables} unit={PAPER_W} screenW={PAPER_W * k} interactive={objectsLive}
              selected={selObj} setSelected={onSelObj} onImages={onImages} onTables={onTables} onExtent={setObjBottom} />
            <InkLayer
              width={PAPER_W * k} height={H * k} strokes={strokes} tool={mode === "write" && tool !== "select" ? tool : "none"}
              {...inkProps(tool, brushes)}
              penOnly={settings.penOnly} onChange={setInk}
              tapMode={mode === "write" && (tool === "text" || tool === "sticky")} onTap={(x, y) => (tool === "sticky" ? addSticky(x, y) : addBox(x, y))}
              eraserRadius={ERASER_SIZES[settings.eraserSize]?.r} eraserMode={settings.eraserMode} scrollEl={() => document.getElementById("nb-main")}
            />
            <StickyLayer notes={notes} unit={PAPER_W} screenW={PAPER_W * k} interactive={mode === "type" || tool === "sticky" || tool === "text" || tool === "select"}
              onChange={onNotes} confirmDelete={confirmNoteDelete} />
            <TextBoxLayer boxes={boxes} unit={PAPER_W} screenW={PAPER_W * k} interactive={mode === "type" || tool === "text" || tool === "select"}
              editing={editingBox} setEditing={setEditingBox} onChange={onBoxes} />
          </div>
        </div>
        <div className="row" style={{ marginTop: 18 }}>
          <button className="btn small" onClick={() => { const h = minH + 560; setMinH(h); queue({ height: h }); }}><Rows3 size={16} /> Thêm chỗ viết</button>
          <button className="btn small" onClick={onNewPage}><Plus size={16} /> Trang mới</button>
        </div>
        {mode === "write" && settings.penOnly && tool !== "select" && <p className="tiny muted" style={{ marginTop: 10 }}>Bút để viết, ngón tay để cuộn.</p>}
        {mode === "write" && tool === "select" && <p className="tiny muted" style={{ marginTop: 10 }}>Đang ở chế độ chọn: chạm vào ảnh, bảng hoặc hộp chữ để chọn. Ảnh chỉ di chuyển khi kéo nút có mũi tên, đổi cỡ bằng chấm ở góc hoặc chụm hai ngón; bấm ổ khoá để giữ ảnh cố định. Chọn lại bút để viết tiếp.</p>}
        {mode === "type" && <p className="tiny muted" style={{ marginTop: 10 }}>Chạm vào chỗ trống bất kỳ trên trang để gõ chữ ở đó. Ảnh và bảng chèn vào ngay chỗ bạn đang gõ hoặc viết, kéo để đặt đâu cũng được.</p>}
      </div>
    </div>
  );
}

const TEXT_COLORS = ["#4b3028", "#526b79", "#a35d44", "#4d6340", "#8a6a2f", "#c2185b", "#7b1fa2", "#1565c0", "#00897b", "#ef6c00"];

function FormatBar({ editor, onImage, onTable, onTextBox }: { editor: Editor | null; onImage: () => void; onTable: () => void; onTextBox: () => void }) {
  const { settings } = useSettings();
  const HL_COLORS = settings.highlightColors;
  const show = (g: string) => !settings.hiddenNotebookTools.includes(g);
  const [, force] = useState(0);
  useEffect(() => {
    if (!editor) return;
    const f = () => force((n) => n + 1);
    editor.on("selectionUpdate", f);
    editor.on("transaction", f);
    return () => { editor.off("selectionUpdate", f); editor.off("transaction", f); };
  }, [editor]);
  if (!editor) return null;
  const c = () => editor.chain().focus();
  const B = ({ on, run, label, children }: { on?: boolean; run: () => void; label: string; children: React.ReactNode }) => (
    <button className={`btn icon small ${on ? "on" : "ghost"}`} onMouseDown={(e) => e.preventDefault()} onClick={run} aria-label={label} title={label}>{children}</button>
  );
  const inTable = editor.isActive("table");
  return (
    <div className="fmt-bar">
{show("headings") && <>
            <B on={editor.isActive("heading", { level: 1 })} run={() => c().toggleHeading({ level: 1 }).run()} label="Tiêu đề lớn"><Heading1 size={18} /></B>
      <B on={editor.isActive("heading", { level: 2 })} run={() => c().toggleHeading({ level: 2 }).run()} label="Tiêu đề"><Heading2 size={18} /></B>
      <B on={editor.isActive("heading", { level: 3 })} run={() => c().toggleHeading({ level: 3 }).run()} label="Tiêu đề nhỏ"><Heading3 size={18} /></B>
      </>}
      {show("marks") && <>
      <B on={editor.isActive("bold")} run={() => c().toggleBold().run()} label="Đậm"><Bold size={17} /></B>
      <B on={editor.isActive("italic")} run={() => c().toggleItalic().run()} label="Nghiêng"><Italic size={17} /></B>
      <B on={editor.isActive("underline")} run={() => c().toggleUnderline().run()} label="Gạch chân"><UIcon size={17} /></B>
      <B on={editor.isActive("strike")} run={() => c().toggleStrike().run()} label="Gạch ngang"><Strikethrough size={17} /></B>
      </>}
      {show("highlight") && HL_COLORS.slice(0, 3).map((col) => (
        <B key={col} on={editor.isActive("highlight", { color: col })} run={() => c().toggleHighlight({ color: col }).run()} label="Tô sáng">
          <span style={{ display: "inline-flex", width: 22, height: 22, borderRadius: 6, background: col, alignItems: "center", justifyContent: "center" }}><Hl size={14} color="#3a2620" /></span>
        </B>
      ))}
      {show("highlight") && (
        <SpectrumButton value={(editor.getAttributes("highlight").color as string) || HL_COLORS[0]} title="Bảng màu tô sáng" quick={HL_COLORS}
          onChange={(col) => editor.chain().setHighlight({ color: col }).run()} onClear={() => editor.chain().focus().unsetHighlight().run()} />
      )}
      {show("size") && <>
      <select className="select" style={{ width: 78, minHeight: 36, fontSize: 14, padding: "0 22px 0 8px" }} aria-label="Cỡ chữ"
        value={(editor.getAttributes("textStyle").fontSize as string) || ""}
        onChange={(e) => (e.target.value ? c().setFontSize(e.target.value).run() : c().unsetFontSize().run())}>
        <option value="">Cỡ</option><option value="15px">Nhỏ</option><option value="18px">Vừa</option><option value="22px">Lớn</option><option value="28px">Rất lớn</option>
      </select>
      </>}
      {show("color") && (() => {
        const cur = (editor.getAttributes("textStyle").color as string) || "";
        return (
          <ColorChip value={cur} title="Màu chữ (bảng phổ màu)" quick={[...settings.penColors, ...TEXT_COLORS]} className="btn icon small ghost"
            onChange={(col) => editor.chain().setColor(col).run()} onClear={() => editor.chain().focus().unsetColor().run()}>
            <span className="fmt-color"><Baseline size={17} /><span style={{ background: cur || "#2f201b" }} /></span>
          </ColorChip>
        );
      })()}
      {show("lists") && <>
      <B on={editor.isActive("bulletList")} run={() => c().toggleBulletList().run()} label="Danh sách"><List size={18} /></B>
      <B on={editor.isActive("orderedList")} run={() => c().toggleOrderedList().run()} label="Danh sách số"><ListOrdered size={18} /></B>
      <B on={editor.isActive("blockquote")} run={() => c().toggleBlockquote().run()} label="Trích dẫn"><Quote size={17} /></B>
      </>}
      {show("align") && <>
      <B on={editor.isActive({ textAlign: "center" })} run={() => c().setTextAlign(editor.isActive({ textAlign: "center" }) ? "left" : "center").run()} label="Căn giữa">{editor.isActive({ textAlign: "center" }) ? <AlignCenter size={17} /> : <AlignLeft size={17} />}</B>
      </>}
      <B run={onTextBox} label="Hộp chữ: gõ ở chỗ bất kỳ trên trang"><Type size={17} /></B>
      {show("table") && <B run={onTable} label="Chèn bảng số liệu (kéo để đặt ở đâu cũng được)"><TableIcon size={17} /></B>}
      {inTable && (
        <>
          <B run={() => c().addRowAfter().run()} label="Thêm hàng"><Rows3 size={16} /></B>
          <B run={() => c().addColumnAfter().run()} label="Thêm cột"><Columns3 size={16} /></B>
          <B run={() => c().deleteTable().run()} label="Xóa bảng"><Trash2 size={16} /></B>
        </>
      )}
      {show("image") && <B run={onImage} label="Chèn ảnh (chọn được nhiều ảnh, kéo để đặt ở đâu cũng được)"><ImagePlus size={17} /></B>}
      <B run={() => editor.chain().focus().undo().run()} label="Hoàn tác"><Undo2 size={17} /></B>
      <B run={() => editor.chain().focus().redo().run()} label="Làm lại"><Redo2 size={17} /></B>
    </div>
  );
}
