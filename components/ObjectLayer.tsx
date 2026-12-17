"use client";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Trash2, Copy, BringToFront, SendToBack, Move, Lock, LockOpen, Rows3, Columns3, Heading, Minus, Plus, Palette, Type } from "lucide-react";
import type { PageImage, PageTable } from "@/lib/types";
import { uid } from "@/lib/db";
import { ColorChip } from "./ColorPicker";

interface Props {
  images: PageImage[];
  tables: PageTable[];
  /** Page width in layout px (800 in the notebook). */
  unit: number;
  /** Page width as seen on screen. */
  screenW: number;
  /** Objects can be selected, moved, resized and edited (false while the pen is writing over them). */
  interactive: boolean;
  selected: string | null;
  setSelected: (id: string | null) => void;
  onImages: (list: PageImage[]) => void;
  onTables: (list: PageTable[]) => void;
  /** Lowest point reached by any object, in layout px (so the page can grow to fit). */
  onExtent?: (bottom: number) => void;
}

export const TABLE_ACCENTS = ["#c5a66d", "#e58fa8", "#7fb7d9", "#8cc68a", "#f2b35e", "#b39ddb"];

export function newTable(x: number, y: number, rows = 3, cols = 3, accent = TABLE_ACCENTS[0]): PageTable {
  return {
    id: uid(), x: +x.toFixed(4), y: +y.toFixed(4), w: +Math.min(0.62, 0.96 - x).toFixed(4),
    rows: Array.from({ length: rows }, () => Array.from({ length: cols }, () => "")), header: true, accent, createdAt: Date.now(),
  };
}

/** Reads a picture file, scales it down and returns it as a data URL with its aspect ratio. */
export async function readImage(file: File, max = 1400, forceJpeg = false): Promise<{ src: string; ar: number }> {
  let w = 0, h = 0;
  let draw: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void;
  try {
    const bmp = await createImageBitmap(file);
    w = bmp.width; h = bmp.height;
    draw = (ctx, cw, ch) => ctx.drawImage(bmp, 0, 0, cw, ch);
  } catch {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    w = img.naturalWidth; h = img.naturalHeight;
    draw = (ctx, cw, ch) => ctx.drawImage(img, 0, 0, cw, ch);
  }
  const scale = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext("2d")!;
  draw(ctx, c.width, c.height);
  const png = !forceJpeg && (file.type === "image/png" || file.type === "image/gif" || file.type === "image/webp");
  return { src: c.toDataURL(png ? "image/png" : "image/jpeg", 0.86), ar: c.height / c.width };
}

/** Pictures and tables placed freely on a page: drag to move, corner to resize, toolbar for the rest. */
function ObjectLayer({ images, tables, unit, screenW, interactive, selected, setSelected, onImages, onTables, onExtent }: Props) {
  const f = unit / 800;
  const ui = unit / Math.max(1, screenW); // keep toolbars at normal size inside a scaled page
  const layer = useRef<HTMLDivElement>(null);

  // tap anywhere else drops the selection
  useEffect(() => {
    if (!selected) return;
    const on = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest?.(`[data-obj="${selected}"]`) || t.closest?.(".color-pop")) return;
      setSelected(null);
    };
    const key = (e: KeyboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      if (a && (a.isContentEditable || a.tagName === "INPUT" || a.tagName === "TEXTAREA")) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (images.some((i) => i.id === selected && i.locked)) return;
        if (images.some((i) => i.id === selected)) onImages(images.filter((i) => i.id !== selected));
        else if (tables.some((t) => t.id === selected)) onTables(tables.filter((t) => t.id !== selected));
        setSelected(null);
      }
      if (e.key === "Escape") setSelected(null);
    };
    document.addEventListener("pointerdown", on, true);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", on, true); document.removeEventListener("keydown", key); };
  }, [selected, images, tables, onImages, onTables, setSelected]);
  useEffect(() => { if (!interactive) setSelected(null); }, [interactive]); // eslint-disable-line react-hooks/exhaustive-deps

  // report how far down the objects reach
  const lastExtent = useRef(0);
  useLayoutEffect(() => {
    const el = layer.current;
    if (!el || !onExtent) return;
    const measure = () => {
      let b = 0;
      el.querySelectorAll<HTMLElement>(":scope > [data-obj]").forEach((c) => { b = Math.max(b, c.offsetTop + c.offsetHeight); });
      if (Math.abs(b - lastExtent.current) > 1) { lastExtent.current = b; onExtent(b); }
    };
    measure();
    const ro = new ResizeObserver(measure);
    el.querySelectorAll<HTMLElement>(":scope > [data-obj]").forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  });

  const patchImg = (id: string, p: Partial<PageImage>) => onImages(images.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const patchTable = (id: string, p: Partial<PageTable>) => onTables(tables.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const order = <T extends { id: string }>(list: T[], id: string, front: boolean) => {
    const it = list.find((x) => x.id === id);
    if (!it) return list;
    const rest = list.filter((x) => x.id !== id);
    return front ? [...rest, it] : [it, ...rest];
  };

  return (
    <div ref={layer} className="obj-layer" style={{ position: "absolute", inset: 0, zIndex: 2, pointerEvents: "none" }}>
      {images.map((im) => (
        <ImageObj key={im.id} im={im} unit={unit} screenW={screenW} ui={ui} interactive={interactive} selected={selected === im.id}
          onSelect={() => setSelected(im.id)} onPatch={(p) => patchImg(im.id, p)}
          onDelete={() => { onImages(images.filter((i) => i.id !== im.id)); setSelected(null); }}
          onDuplicate={() => { const c = { ...im, id: uid(), x: +Math.min(0.9, im.x + 0.03).toFixed(4), y: +(im.y + 0.03).toFixed(4), createdAt: Date.now() }; onImages([...images, c]); setSelected(c.id); }}
          onFront={(front) => onImages(order(images, im.id, front))} />
      ))}
      {tables.map((t) => (
        <TableObj key={t.id} t={t} f={f} unit={unit} screenW={screenW} ui={ui} interactive={interactive} selected={selected === t.id}
          onSelect={() => setSelected(t.id)} onPatch={(p) => patchTable(t.id, p)}
          onDelete={() => { onTables(tables.filter((x) => x.id !== t.id)); setSelected(null); }}
          onDuplicate={() => { const c = { ...t, rows: t.rows.map((r) => [...r]), id: uid(), x: +Math.min(0.9, t.x + 0.03).toFixed(4), y: +(t.y + 0.03).toFixed(4), createdAt: Date.now() }; onTables([...tables, c]); setSelected(c.id); }} />
      ))}
    </div>
  );
}

type Drag = { dx: number; dy: number; dw: number };

/** Pointer dragging shared by pictures and tables. */
function useDrag(screenW: number, onEnd: (mode: "move" | "size", d: Drag) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const start = useRef<{ x: number; y: number; id: number; mode: "move" | "size"; moved: boolean } | null>(null);
  const down = (mode: "move" | "size") => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, mode, moved: false };
    setDrag({ dx: 0, dy: 0, dw: 0 });
  };
  const move = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = (e.clientX - s.x) / screenW, dy = (e.clientY - s.y) / screenW;
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 6) s.moved = true;
    if (!s.moved) return; // a tiny slip of the finger is not a move
    setDrag(s.mode === "move" ? { dx, dy, dw: 0 } : { dx: 0, dy: 0, dw: dx });
  };
  const up = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    start.current = null;
    if (s.moved && drag) onEnd(s.mode, drag);
    setDrag(null);
  };
  return { drag, down, handlers: { onPointerMove: move, onPointerUp: up, onPointerCancel: up } };
}

function ImageObj({ im, unit, screenW, ui, interactive, selected, onSelect, onPatch, onDelete, onDuplicate, onFront }: {
  im: PageImage; unit: number; screenW: number; ui: number; interactive: boolean; selected: boolean;
  onSelect: () => void; onPatch: (p: Partial<PageImage>) => void; onDelete: () => void; onDuplicate: () => void; onFront: (front: boolean) => void;
}) {
  const { drag, down, handlers } = useDrag(screenW, (mode, d) => {
    if (mode === "move") onPatch({ x: +Math.min(0.98, Math.max(-0.5, im.x + d.dx)).toFixed(4), y: +Math.max(0, im.y + d.dy).toFixed(4) });
    else onPatch({ w: +Math.max(0.05, Math.min(1.2, im.w + d.dw)).toFixed(4) });
  });
  // two fingers on a selected picture: pinch to make it bigger or smaller
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d0: number; w0: number } | null>(null);
  const [pw, setPw] = useState<number | null>(null);
  const spread = () => { const [a, b] = [...touches.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const locked = !!im.locked;
  const canEdit = selected && !locked;

  const x = (im.x + (drag?.dx ?? 0)) * unit, y = (im.y + (drag?.dy ?? 0)) * unit;
  const w = Math.max(0.05, pw ?? im.w + (drag?.dw ?? 0)) * unit;
  return (
    <div data-obj={im.id} className={`obj obj-img ${selected ? "sel" : ""} ${locked ? "locked" : ""}`}
      style={{ left: x, top: y, width: w, height: w * im.ar, pointerEvents: interactive ? "auto" : "none", touchAction: canEdit ? "none" : "manipulation", cursor: interactive ? (canEdit ? "move" : "pointer") : undefined }}
      onPointerDown={(e) => {
        if (!interactive) return;
        e.stopPropagation();
        if (e.pointerType === "mouse") {
          // with a mouse, press and drag a picture straight away
          if (!selected) onSelect();
          if (!locked) down("move")(e);
          return;
        }
        // finger or Apple Pencil: touching the picture never moves it; only two fingers resize a selected one
        if (!canEdit || e.pointerType !== "touch") return;
        touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
        if (touches.current.size === 2) pinch.current = { d0: Math.max(10, spread()), w0: im.w };
      }}
      onPointerMove={(e) => {
        if (touches.current.has(e.pointerId)) {
          touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const p = pinch.current;
          if (p && touches.current.size === 2) setPw(Math.max(0.05, Math.min(1.2, p.w0 * (spread() / p.d0))));
          return;
        }
        handlers.onPointerMove(e);
      }}
      onPointerUp={(e) => {
        if (touches.current.delete(e.pointerId)) {
          if (pinch.current && touches.current.size < 2) {
            if (pw !== null && Math.abs(pw - im.w) > 0.005) onPatch({ w: +pw.toFixed(4) });
            pinch.current = null;
            setPw(null);
          }
          return;
        }
        handlers.onPointerUp(e);
      }}
      onPointerCancel={(e) => {
        if (touches.current.delete(e.pointerId)) { pinch.current = null; setPw(null); return; }
        handlers.onPointerCancel(e);
      }}
      onClick={(e) => { e.stopPropagation(); if (interactive && !selected) onSelect(); }}>
      <img src={im.src} alt="" draggable={false} />
      {selected && (
        <>
          <div className="obj-tools" style={{ transform: `scale(${ui})`, ...(im.x > 0.55 ? { left: "auto", right: 0, transformOrigin: "100% 100%" } : { transformOrigin: "0 100%" }) }}
            onPointerDown={(e) => e.stopPropagation()}>
            {locked
              ? <span className="obj-hint"><Lock size={14} /> Đã khoá</span>
              : <span className="obj-move-btn" onPointerDown={down("move")} {...handlers} title="Giữ và kéo để di chuyển ảnh"><Move size={15} /> Kéo</span>}
            <button className={locked ? "on" : ""} onClick={() => onPatch({ locked: !locked })} aria-label={locked ? "Mở khoá ảnh" : "Khoá ảnh"} title={locked ? "Mở khoá để di chuyển, đổi cỡ" : "Khoá ảnh tại chỗ"}>
              {locked ? <LockOpen size={15} /> : <Lock size={15} />}
            </button>
            <button onClick={onDuplicate} aria-label="Nhân bản ảnh" title="Nhân bản"><Copy size={15} /></button>
            <button onClick={() => onFront(true)} aria-label="Đưa lên trên" title="Đưa lên trên"><BringToFront size={15} /></button>
            <button onClick={() => onFront(false)} aria-label="Đưa xuống dưới" title="Đưa xuống dưới"><SendToBack size={15} /></button>
            {!locked && <button onClick={onDelete} aria-label="Xóa ảnh" title="Xóa ảnh"><Trash2 size={15} /></button>}
          </div>
          {!locked && (
            <>
              <span className="obj-move" style={{ transform: `scale(${ui})` }} onPointerDown={down("move")} {...handlers} aria-label="Kéo để di chuyển ảnh" title="Kéo để di chuyển"><Move size={14} /></span>
              <span className="obj-corner" style={{ transform: `scale(${ui})` }} onPointerDown={down("size")} {...handlers} aria-label="Kéo để đổi cỡ ảnh" title="Kéo để đổi cỡ" />
            </>
          )}
        </>
      )}
    </div>
  );
}

function TableObj({ t, f, unit, screenW, ui, interactive, selected, onSelect, onPatch, onDelete, onDuplicate }: {
  t: PageTable; f: number; unit: number; screenW: number; ui: number; interactive: boolean; selected: boolean;
  onSelect: () => void; onPatch: (p: Partial<PageTable>) => void; onDelete: () => void; onDuplicate: () => void;
}) {
  const [fc, setFc] = useState<[number, number] | null>(null);
  const { drag, down, handlers } = useDrag(screenW, (mode, d) => {
    if (mode === "move") onPatch({ x: +Math.min(0.95, Math.max(-0.3, t.x + d.dx)).toFixed(4), y: +Math.max(0, t.y + d.dy).toFixed(4) });
    else onPatch({ w: +Math.max(0.15, Math.min(1.1, t.w + d.dw)).toFixed(4) });
  });
  const x = (t.x + (drag?.dx ?? 0)) * unit, y = (t.y + (drag?.dy ?? 0)) * unit;
  const w = Math.max(0.15, t.w + (drag?.dw ?? 0)) * unit;
  const cols = Math.max(1, ...t.rows.map((r) => r.length));
  const setCell = (r: number, c: number, v: string) => onPatch({ rows: t.rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)) });
  const [r0, c0] = fc ?? [t.rows.length - 1, cols - 1];
  const addRow = () => { const rows = [...t.rows]; rows.splice(r0 + 1, 0, Array.from({ length: cols }, () => "")); onPatch({ rows }); };
  const addCol = () => onPatch({ rows: t.rows.map((row) => { const n = [...row]; while (n.length < cols) n.push(""); n.splice(c0 + 1, 0, ""); return n; }) });
  const delRow = () => { if (t.rows.length <= 1) return; onPatch({ rows: t.rows.filter((_, i) => i !== r0) }); setFc(null); };
  const delCol = () => { if (cols <= 1) return; onPatch({ rows: t.rows.map((row) => row.filter((_, j) => j !== c0)) }); setFc(null); };
  const pad = `${4 * f}px ${8 * f}px`;
  const text = t.color || "#2f201b";
  return (
    <div data-obj={t.id} className={`obj obj-table ${selected ? "sel" : ""}`} style={{ left: x, top: y, width: w, pointerEvents: interactive ? "auto" : "none" }}
      onPointerDownCapture={() => { if (interactive && !selected) onSelect(); }} onClick={(e) => e.stopPropagation()}>
      {interactive && (
        <span className="obj-grip" style={{ transform: `scale(${ui})`, background: t.accent }} onPointerDown={(e) => { onSelect(); down("move")(e); }} {...handlers}
          aria-label="Kéo để di chuyển bảng" title="Kéo để di chuyển bảng"><Move size={14} /></span>
      )}
      {selected && (
        <div className="obj-tools" style={{ transform: `scale(${ui})`, ...(t.x > 0.5 ? { left: "auto", right: 0, transformOrigin: "100% 100%" } : { transformOrigin: "0 100%" }) }}
          onPointerDown={(e) => e.stopPropagation()}>
          <button onMouseDown={(e) => e.preventDefault()} onClick={addRow} title="Thêm hàng" aria-label="Thêm hàng"><Rows3 size={15} /><Plus size={11} /></button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={delRow} title="Xóa hàng đang chọn" aria-label="Xóa hàng"><Rows3 size={15} /><Minus size={11} /></button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={addCol} title="Thêm cột" aria-label="Thêm cột"><Columns3 size={15} /><Plus size={11} /></button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={delCol} title="Xóa cột đang chọn" aria-label="Xóa cột"><Columns3 size={15} /><Minus size={11} /></button>
          <button className={t.header ? "on" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => onPatch({ header: !t.header })} title="Hàng tiêu đề" aria-label="Hàng tiêu đề"><Heading size={15} /></button>
          <ColorChip value={t.accent} onChange={(c) => onPatch({ accent: c })} title="Màu khung bảng" quick={TABLE_ACCENTS} className="obj-color"><Palette size={15} /><span className="obj-dot" style={{ background: t.accent }} /></ColorChip>
          <ColorChip value={text} onChange={(c) => onPatch({ color: c })} title="Màu chữ trong bảng" className="obj-color"><Type size={15} /><span className="obj-dot" style={{ background: text }} /></ColorChip>
          <button onMouseDown={(e) => e.preventDefault()} onClick={onDuplicate} title="Nhân bản bảng" aria-label="Nhân bản bảng"><Copy size={15} /></button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={onDelete} title="Xóa bảng" aria-label="Xóa bảng"><Trash2 size={15} /></button>
        </div>
      )}
      <table className="free-table" style={{ fontSize: 16 * f, color: text, ["--acc" as string]: t.accent }}>
        <tbody>
          {t.rows.map((row, r) => (
            <tr key={r} className={t.header && r === 0 ? "head" : ""}>
              {Array.from({ length: cols }, (_, c) => (
                <td key={c} className={fc && fc[0] === r && fc[1] === c && selected ? "focus" : ""} style={{ padding: pad }}>
                  <Cell value={row[c] ?? ""} editable={interactive} onFocus={() => setFc([r, c])} onChange={(v) => setCell(r, c, v)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {selected && <span className="obj-width" style={{ transform: `scale(${ui})` }} onPointerDown={down("size")} {...handlers} aria-label="Kéo để đổi độ rộng bảng" title="Kéo để đổi độ rộng" />}
    </div>
  );
}

/** One editable table cell. Kept uncontrolled while typing so the caret never jumps. */
function Cell({ value, editable, onChange, onFocus }: { value: string; editable: boolean; onChange: (v: string) => void; onFocus: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerText !== value) el.innerText = value;
  }, [value]);
  return (
    <div ref={ref} className="cell" contentEditable={editable} suppressContentEditableWarning spellCheck
      onFocus={onFocus}
      onInput={(e) => onChange((e.currentTarget.innerText || "").replace(/\n$/, ""))}
      onPaste={(e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); }} />
  );
}

// skip redrawing when nothing it shows has changed (e.g. while writing by hand)
export default memo(ObjectLayer);
