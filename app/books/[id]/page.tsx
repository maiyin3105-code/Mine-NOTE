"use client";
import { useEffect, useMemo, useRef, useState } from "react";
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
  Plus, Keyboard, PenLine, Highlighter, Eraser, Undo2, Redo2, Bold, Italic, Underline as UIcon, Heading1, Heading2, Heading3,
  List, ListOrdered, Quote, Table as TableIcon, ImagePlus, Highlighter as Hl, Copy, Trash2, Pencil, ChevronUp, ChevronDown,
  PanelLeft, Search, ZoomIn, ZoomOut, Maximize2, Minimize2, Download, X, Rows3, Columns3, Strikethrough, AlignLeft, AlignCenter,
} from "lucide-react";
import { db } from "@/lib/db";
import { addPage, duplicatePage, renumber, TEMPLATES, PAPER_W } from "@/lib/notebooks";
import type { NotebookPage, Stroke, TemplateKind } from "@/lib/types";
import EraserOptions from "@/components/EraserOptions";
import { ERASER_SIZES } from "@/components/InkLayer";
import InkLayer, { type InkTool } from "@/components/InkLayer";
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
  const pages = useLiveQuery(() => db.pages.where("notebookId").equals(id).sortBy("order"), [id]);
  usePageTitle(nb?.title);
  const { focus, setFocus } = useFocusMode();
  const [cur, setCur] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(true);
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<NotebookPage | null>(null);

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

  const filtered = useMemo(() => {
    if (!pages) return [];
    const t = q.trim().toLowerCase();
    return t ? pages.filter((p) => p.title.toLowerCase().includes(t) || p.text.toLowerCase().includes(t)) : pages;
  }, [pages, q]);

  if (nb === undefined || pages === undefined) return <div className="content"><span className="spinner" /></div>;
  if (nb === null) return <div className="content"><div className="empty" style={{ marginTop: 30 }}><h3>Không tìm thấy sổ tay</h3></div></div>;
  const page = pages.find((p) => p.id === cur) ?? pages[0];

  const newPage = async () => {
    const p = await addPage(nb.id, nb.template, undefined, undefined, page?.order);
    setCur(p.id);
  };
  const move = async (p: NotebookPage, dir: -1 | 1) => {
    const i = pages.findIndex((x) => x.id === p.id);
    const j = i + dir;
    if (j < 0 || j >= pages.length) return;
    await db.pages.update(p.id, { order: pages[j].order });
    await db.pages.update(pages[j].id, { order: p.order });
    await renumber(nb.id);
  };
  const remove = async (p: NotebookPage) => {
    if (pages.length === 1) { alert("Sổ tay cần ít nhất một trang."); return; }
    if (!confirm(`Xóa trang “${p.title}”?`)) return;
    await db.pages.delete(p.id);
    await renumber(nb.id);
  };
  const exportHtml = () => {
    const body = pages.map((p) => `<section><h1>${p.title}</h1>${p.cornellCue ? `<p><b>Gợi ý:</b> ${p.cornellCue}</p>` : ""}${pageHtml(p)}${p.cornellSummary ? `<p><b>Tóm tắt:</b> ${p.cornellSummary}</p>` : ""}${p.strokes.length ? `<p><i>(Trang có ${p.strokes.length} nét viết tay — xem trong ứng dụng)</i></p>` : ""}</section>`).join("<hr/>");
    const blob = new Blob([`<!doctype html><meta charset="utf-8"><title>${nb.title}</title><style>body{font-family:Georgia,serif;max-width:760px;margin:40px auto;line-height:1.7;color:#3a2620}h1{font-size:1.6em}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 8px}</style><h1>${nb.title}</h1>${body}`], { type: "text/html" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${nb.title}.html`;
    a.click();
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
              <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title}</span>
            </div>
          ))}
          {q && filtered.length === 0 && <p className="small muted">Không có trang nào khớp.</p>}
          {page && (
            <div className="col" style={{ gap: 4, marginTop: 14, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
              <span className="eyebrow">Trang hiện tại</span>
              <button className="btn small ghost" style={{ justifyContent: "flex-start" }} onClick={() => setRenaming(page)}><Pencil size={15} /> Đổi tên</button>
              <button className="btn small ghost" style={{ justifyContent: "flex-start" }} onClick={async () => setCur((await duplicatePage(page)).id)}><Copy size={15} /> Nhân bản</button>
              <div className="row" style={{ gap: 2 }}>
                <button className="btn small ghost grow" onClick={() => move(page, -1)}><ChevronUp size={15} /> Lên</button>
                <button className="btn small ghost grow" onClick={() => move(page, 1)}><ChevronDown size={15} /> Xuống</button>
              </div>
              <button className="btn small ghost danger" style={{ justifyContent: "flex-start", borderColor: "transparent" }} onClick={() => remove(page)}><Trash2 size={15} /> Xóa trang</button>
              <button className="btn small ghost" style={{ justifyContent: "flex-start" }} onClick={exportHtml}><Download size={15} /> Xuất sổ (HTML)</button>
            </div>
          )}
        </aside>
      )}
      <div className="nb-main" id="nb-main">
        {page && (
          <PageEditor key={page.id} page={page} listOpen={listOpen} toggleList={() => setListOpen(!listOpen)} focus={focus} setFocus={setFocus} onNewPage={newPage} />
        )}
      </div>
      <RenameModal page={renaming} onClose={() => setRenaming(null)} />
    </div>
  );
}

function RenameModal({ page, onClose }: { page: NotebookPage | null; onClose: () => void }) {
  const [v, setV] = useState("");
  const [k, setK] = useState<string | null>(null);
  if ((page?.id ?? null) !== k) { setK(page?.id ?? null); setV(page?.title ?? ""); }
  const save = async () => { if (page) await db.pages.update(page.id, { title: v.trim() || page.title }); onClose(); };
  return (
    <Modal open={!!page} onClose={onClose} title="Đổi tên trang" actions={<><button className="btn" onClick={onClose}>Hủy</button><button className="btn primary" onClick={save}>Lưu</button></>}>
      <input className="input" autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
    </Modal>
  );
}

function TemplateBg({ kind, h }: { kind: TemplateKind; h: number }) {
  const line = "rgba(128, 91, 69, 0.16)";
  const style: React.CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none" };
  if (kind === "lined" || kind === "cornell" || kind === "study") {
    style.backgroundImage = `repeating-linear-gradient(to bottom, transparent 0 31px, ${line} 31px 32px)`;
    style.backgroundPosition = "0 56px";
    style.backgroundSize = "100% 32px";
    style.backgroundRepeat = "repeat-y";
    style.top = 56;
  } else if (kind === "dotted") {
    style.backgroundImage = `radial-gradient(circle, rgba(128,91,69,.28) 1.1px, transparent 1.3px)`;
    style.backgroundSize = "32px 32px";
    style.backgroundPosition = "16px 16px";
  } else if (kind === "grid") {
    style.backgroundImage = `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px)`;
    style.backgroundSize = "32px 32px";
  }
  return (
    <div className="tpl" style={{ height: h }}>
      <div style={style} />
      {kind === "study" && <div style={{ position: "absolute", top: 0, bottom: 0, left: 48, width: 1, background: "rgba(163, 93, 68, 0.25)" }} />}
      {kind === "cornell" && (
        <>
          <div style={{ position: "absolute", top: 0, bottom: 170, left: 230, width: 1.5, background: "rgba(128,91,69,.35)" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 170, height: 1.5, background: "rgba(128,91,69,.35)" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 169, background: "#fffdf8" }} />
          <span className="cornell-h" style={{ left: 24, top: 24 }}>Gợi ý · Cues</span>
          <span className="cornell-h" style={{ left: 254, top: 24 }}>Ghi chép · Notes</span>
          <span className="cornell-h" style={{ left: 32, bottom: 140 }}>Tóm tắt · Summary</span>
        </>
      )}
    </div>
  );
}

function PageEditor({ page, listOpen, toggleList, focus, setFocus, onNewPage }: {
  page: NotebookPage; listOpen: boolean; toggleList: () => void; focus: boolean; setFocus: (v: boolean) => void; onNewPage: () => void;
}) {
  const { settings } = useSettings();
  const PEN_COLORS = settings.penColors;
  const HL_COLORS = settings.highlightColors;
  const PEN_SIZES = settings.penWidths;
  const [mode, setMode] = useState<"type" | "write">(page.strokes.length && !page.text ? "write" : "type");
  const [tool, setTool] = useState<InkTool>("pen");
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [hl, setHl] = useState(HL_COLORS[0]);
  const [size, setSize] = useState(PEN_SIZES[1] ?? 2.4);
  const [strokes, setStrokes] = useState<Stroke[]>(page.strokes);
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

  const flush = () => {
    window.clearTimeout(saveT.current);
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length) {
      db.pages.update(page.id, { ...patch, updatedAt: Date.now() });
      db.notebooks.update(page.notebookId, { updatedAt: Date.now() });
    }
    setSaved(true);
  };
  const queue = (patch: Partial<NotebookPage>) => {
    pending.current = { ...pending.current, ...patch };
    setSaved(false);
    window.clearTimeout(saveT.current);
    saveT.current = window.setTimeout(flush, 600);
  };
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      ...baseExtensions(),
      Placeholder.configure({ placeholder: "Bắt đầu ghi chép… (hoặc chuyển sang Viết tay để dùng Apple Pencil)" }),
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
  const H = Math.max(minH, contentH + (template === "cornell" ? 190 : 0));

  const setInk = (s: Stroke[]) => {
    undo.current.push(strokes);
    redo.current = [];
    setStrokes(s);
    queue({ strokes: s });
    force((n) => n + 1);
  };
  const inkUndo = () => { const p = undo.current.pop(); if (!p) return; redo.current.push(strokes); setStrokes(p); queue({ strokes: p }); force((n) => n + 1); };
  const inkRedo = () => { const p = redo.current.pop(); if (!p) return; undo.current.push(strokes); setStrokes(p); queue({ strokes: p }); force((n) => n + 1); };

  const insertImage = async (file: File) => {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / bmp.width);
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    editor?.chain().focus().setImage({ src: c.toDataURL("image/jpeg", 0.85) }).run();
  };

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
          {mode === "type" ? <FormatBar editor={editor} onImage={() => imgInput.current?.click()} /> : (
            <>
              <button className={`btn icon small ${tool === "pen" ? "on" : "ghost"}`} onClick={() => setTool("pen")} aria-label="Bút"><PenLine size={18} /></button>
              <button className={`btn icon small ${tool === "highlighter" ? "on" : "ghost"}`} onClick={() => setTool("highlighter")} aria-label="Dạ quang"><Highlighter size={18} /></button>
              <button className={`btn icon small ${tool === "eraser" ? "on" : "ghost"}`} onClick={() => setTool("eraser")} aria-label="Tẩy"><Eraser size={18} /></button>
              {tool === "eraser" && <EraserOptions />}
              {tool !== "eraser" && <span className="sep" />}
              {tool !== "eraser" && (tool === "highlighter" ? HL_COLORS : PEN_COLORS).map((c) => (
                <button key={c} className={`swatch ${(tool === "highlighter" ? hl : color) === c ? "on" : ""}`} style={{ background: c }} onClick={() => (tool === "highlighter" ? setHl(c) : setColor(c))} aria-label="Màu bút" />
              ))}
              {tool === "pen" && (
                <select className="select" style={{ width: 84, minHeight: 36, fontSize: 14 }} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Độ dày">
                  {PEN_SIZES.map((w, i) => <option key={i} value={w}>{["Mảnh", "Vừa", "Đậm"][i] ?? w}</option>)}
                  <option value={Math.round(PEN_SIZES[2] * 1.5 * 10) / 10}>Rất đậm</option>
                </select>
              )}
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
          <button className="btn icon small ghost" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))} aria-label="Thu nhỏ"><ZoomOut size={17} /></button>
          <button className="btn icon small ghost" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(1)))} aria-label="Phóng to"><ZoomIn size={17} /></button>
          <button className={`btn icon small ${focus ? "on" : "ghost"}`} onClick={() => setFocus(!focus)} aria-label="Tập trung">{focus ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>
          <span className="tiny muted" style={{ padding: "0 6px", minWidth: 70 }}>{saved ? "Đã lưu ✓" : "Đang lưu…"}</span>
        </div>
      </div>
      <input ref={imgInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) insertImage(f); e.target.value = ""; }} />

      <div className="nb-stage" ref={stageRef}>
        <div style={{ width: PAPER_W * k, height: H * k, position: "relative" }}>
          <div className={`nb-paper ${template === "cornell" ? "cornell" : ""}`} style={{ height: H, transform: `scale(${k})` }}>
            <TemplateBg kind={template} h={H} />
            {template === "cornell" && (
              <>
                <div className="cornell-cue"><textarea value={cue} placeholder="Từ khóa, câu hỏi…" onChange={(e) => { setCue(e.target.value); queue({ cornellCue: e.target.value }); }} disabled={mode === "write"} /></div>
                <div className="cornell-sum"><textarea value={sum} placeholder="Tóm tắt trang này trong 2–3 câu…" onChange={(e) => { setSum(e.target.value); queue({ cornellSummary: e.target.value }); }} disabled={mode === "write"} /></div>
              </>
            )}
            <div className="nb-text" ref={textRef} style={{ paddingLeft: template === "study" ? 76 : undefined, minHeight: minH - (template === "cornell" ? 190 : 0) }}>
              <EditorContent editor={editor} />
            </div>
            <InkLayer
              width={PAPER_W * k} height={H * k} strokes={strokes} tool={mode === "write" ? tool : "none"}
              color={tool === "highlighter" ? hl : color} size={tool === "highlighter" ? 20 : size}
              penOnly={settings.penOnly} onChange={setInk}
              eraserRadius={ERASER_SIZES[settings.eraserSize]?.r} eraserMode={settings.eraserMode} scrollEl={() => document.getElementById("nb-main")}
            />
          </div>
        </div>
        <div className="row" style={{ marginTop: 18 }}>
          <button className="btn small" onClick={() => { const h = minH + 560; setMinH(h); queue({ height: h }); }}><Rows3 size={16} /> Thêm chỗ viết</button>
          <button className="btn small" onClick={onNewPage}><Plus size={16} /> Trang mới</button>
        </div>
        {mode === "write" && settings.penOnly && <p className="tiny muted" style={{ marginTop: 10 }}>Bút để viết, ngón tay để cuộn.</p>}
      </div>
    </div>
  );
}

function FormatBar({ editor, onImage }: { editor: Editor | null; onImage: () => void }) {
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
      {show("size") && <>
      <select className="select" style={{ width: 78, minHeight: 36, fontSize: 14, padding: "0 22px 0 8px" }} aria-label="Cỡ chữ"
        value={(editor.getAttributes("textStyle").fontSize as string) || ""}
        onChange={(e) => (e.target.value ? c().setFontSize(e.target.value).run() : c().unsetFontSize().run())}>
        <option value="">Cỡ</option><option value="15px">Nhỏ</option><option value="18px">Vừa</option><option value="22px">Lớn</option><option value="28px">Rất lớn</option>
      </select>
      </>}
      {show("color") && <>
      <select className="select" style={{ width: 70, minHeight: 36, fontSize: 14, padding: "0 22px 0 8px" }} aria-label="Màu chữ"
        value={(editor.getAttributes("textStyle").color as string) || ""}
        onChange={(e) => (e.target.value ? c().setColor(e.target.value).run() : c().unsetColor().run())}>
        <option value="">Màu</option><option value="#4b3028">Nâu</option><option value="#526b79">Xanh</option><option value="#a35d44">Đỏ</option><option value="#4d6340">Lục</option><option value="#8a6a2f">Vàng</option>
      </select>
      </>}
      {show("lists") && <>
      <B on={editor.isActive("bulletList")} run={() => c().toggleBulletList().run()} label="Danh sách"><List size={18} /></B>
      <B on={editor.isActive("orderedList")} run={() => c().toggleOrderedList().run()} label="Danh sách số"><ListOrdered size={18} /></B>
      <B on={editor.isActive("blockquote")} run={() => c().toggleBlockquote().run()} label="Trích dẫn"><Quote size={17} /></B>
      </>}
      {show("align") && <>
      <B on={editor.isActive({ textAlign: "center" })} run={() => c().setTextAlign(editor.isActive({ textAlign: "center" }) ? "left" : "center").run()} label="Căn giữa">{editor.isActive({ textAlign: "center" }) ? <AlignCenter size={17} /> : <AlignLeft size={17} />}</B>
      </>}
      {show("table") && <B run={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} label="Chèn bảng"><TableIcon size={17} /></B>}
      {inTable && (
        <>
          <B run={() => c().addRowAfter().run()} label="Thêm hàng"><Rows3 size={16} /></B>
          <B run={() => c().addColumnAfter().run()} label="Thêm cột"><Columns3 size={16} /></B>
          <B run={() => c().deleteTable().run()} label="Xóa bảng"><Trash2 size={16} /></B>
        </>
      )}
      {show("image") && <B run={onImage} label="Chèn ảnh"><ImagePlus size={17} /></B>}
      <B run={() => editor.chain().focus().undo().run()} label="Hoàn tác"><Undo2 size={17} /></B>
      <B run={() => editor.chain().focus().redo().run()} label="Làm lại"><Redo2 size={17} /></B>
    </div>
  );
}
