"use client";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Move, Trash2, Minus, Plus, Bold, Highlighter } from "lucide-react";
import type { TextBox } from "@/lib/types";
import { ColorChip } from "./ColorPicker";
import { useSettings } from "@/lib/settings";

interface Props {
  boxes: TextBox[];
  /** Page width in layout px (800 in the notebook, where the paper is scaled with CSS; the page width in documents). */
  unit: number;
  /** Page width as seen on screen (for turning finger/pen movement into page coordinates). */
  screenW: number;
  /** Boxes can be tapped to edit (false while drawing so the pen writes over them). */
  interactive: boolean;
  editing: string | null;
  setEditing: (id: string | null) => void;
  onChange: (boxes: TextBox[]) => void;
}

/** Typed text boxes placed anywhere on a page. */
function TextBoxLayer({ boxes, unit, screenW, interactive, editing, setEditing, onChange }: Props) {
  const f = unit / 800;
  const update = (id: string, patch: Partial<TextBox>) => onChange(boxes.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const remove = (id: string) => { onChange(boxes.filter((b) => b.id !== id)); setEditing(null); };

  // leaving an empty box removes it
  const prev = useRef<string | null>(null);
  useEffect(() => {
    const was = prev.current;
    prev.current = editing;
    if (was && was !== editing) {
      const b = boxes.find((x) => x.id === was);
      if (b && !b.text.trim()) onChange(boxes.filter((x) => x.id !== was));
    }
  }, [editing, boxes, onChange]);

  return (
    <div className="tb-layer" style={{ position: "absolute", inset: 0, zIndex: 6, pointerEvents: "none" }}>
      {boxes.map((b) => (
        <Box key={b.id} b={b} f={f} unit={unit} screenW={screenW} interactive={interactive} editing={editing === b.id}
          onEdit={() => setEditing(b.id)} onDone={() => setEditing(null)} onPatch={(p) => update(b.id, p)} onRemove={() => remove(b.id)} />
      ))}
    </div>
  );
}

function Box({ b, f, unit, screenW, interactive, editing, onEdit, onDone, onPatch, onRemove }: {
  b: TextBox; f: number; unit: number; screenW: number; interactive: boolean; editing: boolean;
  onEdit: () => void; onDone: () => void; onPatch: (p: Partial<TextBox>) => void; onRemove: () => void;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(b.text);
  const [drag, setDrag] = useState<{ dx: number; dy: number; dw: number } | null>(null);
  const start = useRef<{ x: number; y: number; id: number; mode: "move" | "width" } | null>(null);
  useEffect(() => { if (!editing) setText(b.text); }, [b.text, editing]);

  // grow the textarea with its content
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text, editing, b.w, b.size, unit]);
  useEffect(() => { if (editing) { const el = ta.current; el?.focus({ preventScroll: true }); el?.setSelectionRange(el.value.length, el.value.length); } }, [editing]);

  const commitText = (v: string) => { setText(v); onPatch({ text: v }); };
  const down = (mode: "move" | "width") => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, mode };
    setDrag({ dx: 0, dy: 0, dw: 0 });
  };
  const move = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = (e.clientX - s.x) / screenW, dy = (e.clientY - s.y) / screenW;
    setDrag(s.mode === "move" ? { dx, dy, dw: 0 } : { dx: 0, dy: 0, dw: dx });
  };
  const up = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId || !drag) return;
    start.current = null;
    if (s.mode === "move") onPatch({ x: +(b.x + drag.dx).toFixed(4), y: +(b.y + drag.dy).toFixed(4) });
    else onPatch({ w: +Math.max(0.08, b.w + drag.dw).toFixed(4) });
    setDrag(null);
  };

  const x = (b.x + (drag?.dx ?? 0)) * unit, y = (b.y + (drag?.dy ?? 0)) * unit;
  const w = Math.max(0.08, b.w + (drag?.dw ?? 0)) * unit;
  const { settings } = useSettings();
  const font: React.CSSProperties = { fontSize: b.size * f, lineHeight: 1.4, color: b.color, fontFamily: "var(--font-read)", fontWeight: b.bold ? 700 : undefined };
  const bg: React.CSSProperties = b.bg ? { background: b.bg } : {};
  const ui = unit / Math.max(1, screenW); // keep the little toolbar at normal size inside a scaled page

  if (!editing) {
    return (
      <div className="tb-box" style={{ left: x, top: y, width: w, ...font, ...bg, pointerEvents: interactive ? "auto" : "none", cursor: interactive ? "text" : undefined }}
        onClick={(e) => { if (!interactive) return; e.stopPropagation(); onEdit(); }}>
        {b.text || " "}
      </div>
    );
  }
  return (
    <div className="tb-box editing" data-tb={b.id} style={{ left: x, top: y, width: w, pointerEvents: "auto", ...bg }}>
      <div className="tb-tools" style={b.x > 0.55 ? { left: "auto", right: 0, transform: `scale(${ui})`, transformOrigin: "100% 100%" } : { transform: `scale(${ui})`, transformOrigin: "0 100%" }}>
        <button onPointerDown={down("move")} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ touchAction: "none", cursor: "move" }} aria-label="Kéo để di chuyển" title="Kéo để di chuyển"><Move size={15} /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => onPatch({ size: Math.max(14, b.size - 2) })} aria-label="Chữ nhỏ hơn"><Minus size={15} /></button>
        <span className="tb-size">{b.size}</span>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => onPatch({ size: Math.min(48, b.size + 2) })} aria-label="Chữ to hơn"><Plus size={15} /></button>
        <ColorChip value={b.color} onChange={(c) => onPatch({ color: c })} title="Màu chữ" quick={settings.penColors} className="tb-color">
          <span className="tb-a" style={{ color: b.color, borderBottomColor: b.color }}>A</span>
        </ColorChip>
        <ColorChip value={b.bg ?? ""} onChange={(c) => onPatch({ bg: c })} title="Màu nền (tô sáng)" quick={settings.highlightColors} onClear={() => onPatch({ bg: undefined })} className="tb-color">
          <Highlighter size={15} /><span className="tb-dot" style={{ background: b.bg || "transparent" }} />
        </ColorChip>
        <button className={b.bold ? "on" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => onPatch({ bold: !b.bold })} aria-label="Chữ đậm" title="Chữ đậm"><Bold size={15} /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={onRemove} aria-label="Xóa hộp chữ"><Trash2 size={15} /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={onDone}>Xong</button>
      </div>
      <textarea ref={ta} value={text} rows={1} placeholder="Gõ chữ…" spellCheck style={{ ...font, width: "100%" }}
        onChange={(e) => commitText(e.target.value)}
        onBlur={(e) => { const r = e.relatedTarget as HTMLElement | null; if (!r?.closest?.(".tb-tools, .color-pop") && !document.querySelector(".color-pop")) onDone(); }}
        onKeyDown={(e) => { if (e.key === "Escape") onDone(); }} />
      <span className="tb-width" onPointerDown={down("width")} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Kéo để đổi độ rộng" title="Kéo để đổi độ rộng" />
    </div>
  );
}

/** Focuses a just-created box. Call it inside the tap/click handler (after flushSync) so iPad opens the keyboard. */
export function focusBox(id: string) {
  const el = document.querySelector<HTMLTextAreaElement>(`[data-tb="${id}"] textarea`);
  el?.focus({ preventScroll: true });
}

// skip redrawing when nothing it shows has changed (e.g. while writing by hand)
export default memo(TextBoxLayer);
