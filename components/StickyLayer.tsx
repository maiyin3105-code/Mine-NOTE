"use client";
import { memo, useEffect, useRef, useState } from "react";
import { Trash2, GripHorizontal } from "lucide-react";
import type { StickyNote } from "@/lib/types";

export const STICKY_COLORS = ["#f7dd72", "#f9b8c4", "#a9dcf2", "#bde6a8", "#ffc78a", "#d9c6f2"];
export const STICKY_W = 0.24;
export const STICKY_H = 0.24;

export interface StickyRect { x: number; y: number; w: number; h: number }
/** Moving a note carries what was written on it; deleting it removes that writing too. */
export type StickyMove = { rect: StickyRect; dx: number; dy: number };
export type StickyEffect = ({ kind: "move" } & StickyMove) | { kind: "delete"; rect: StickyRect };

interface Props {
  notes: StickyNote[];
  unit: number; // page width in layout px
  screenW: number; // page width on screen
  /** Notes can be dragged, resized and typed in (false while drawing, so the pen writes on top of them). */
  interactive: boolean;
  onChange: (notes: StickyNote[], effect?: StickyEffect) => void;
  /** Called before deleting; return false to keep the note. */
  confirmDelete?: (n: StickyNote) => boolean;
}

export const rectOf = (n: StickyNote): StickyRect => ({ x: n.x, y: n.y, w: n.w ?? STICKY_W, h: n.h ?? STICKY_H });

/** Paper sticky notes. Comments (kind "comment") are drawn elsewhere. */
function StickyLayer({ notes, unit, screenW, interactive, onChange, confirmDelete }: Props) {
  const [active, setActive] = useState<string | null>(null);
  const list = notes.filter((n) => n.kind === "sticky");
  useEffect(() => { if (!interactive) setActive(null); }, [interactive]);
  // a freshly created note opens for typing
  useEffect(() => {
    const o = list.find((n) => n.open && Date.now() - n.createdAt < 4000);
    if (o && interactive) setActive(o.id);
  }, [list.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (id: string, p: Partial<StickyNote>, move?: StickyMove) => onChange(notes.map((n) => (n.id === id ? { ...n, ...p } : n)), move && { kind: "move", ...move });
  return (
    <>
      {list.map((n) => (
        <Note key={n.id} n={n} unit={unit} screenW={screenW} interactive={interactive} active={active === n.id}
          onActivate={() => setActive(n.id)}
          onPatch={(p, move) => patch(n.id, p, move)}
          onDelete={() => { if (confirmDelete && !confirmDelete(n)) return; onChange(notes.filter((x) => x.id !== n.id), { kind: "delete", rect: rectOf(n) }); setActive(null); }} />
      ))}
    </>
  );
}

function Note({ n, unit, screenW, interactive, active, onActivate, onPatch, onDelete }: {
  n: StickyNote; unit: number; screenW: number; interactive: boolean; active: boolean;
  onActivate: () => void; onPatch: (p: Partial<StickyNote>, move?: StickyMove) => void; onDelete: () => void;
}) {
  const r = rectOf(n);
  const [drag, setDrag] = useState<{ dx: number; dy: number; dw: number; dh: number } | null>(null);
  const start = useRef<{ x: number; y: number; id: number; mode: "move" | "size" } | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(n.text);
  useEffect(() => setText(n.text), [n.text]);
  useEffect(() => {
    if (!active || !n.open) return;
    if (Date.now() - n.createdAt < 4000) ta.current?.focus({ preventScroll: true });
    onPatch({ open: false });
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (mode: "move" | "size") => (e: React.PointerEvent) => {
    if (!interactive) return;
    e.preventDefault();
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, mode };
    setDrag({ dx: 0, dy: 0, dw: 0, dh: 0 });
    onActivate();
  };
  const move = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = (e.clientX - s.x) / screenW, dy = (e.clientY - s.y) / screenW;
    setDrag(s.mode === "move" ? { dx, dy, dw: 0, dh: 0 } : { dx: 0, dy: 0, dw: dx, dh: dy });
  };
  const up = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId || !drag) return;
    start.current = null;
    if (s.mode === "move") {
      if (Math.hypot(drag.dx, drag.dy) * screenW > 2) onPatch({ x: +(r.x + drag.dx).toFixed(4), y: +(r.y + drag.dy).toFixed(4) }, { rect: r, dx: drag.dx, dy: drag.dy });
    } else {
      onPatch({ w: +Math.max(0.1, r.w + drag.dw).toFixed(4), h: +Math.max(0.08, r.h + drag.dh).toFixed(4) });
    }
    setDrag(null);
  };

  const left = (r.x + (drag?.dx ?? 0)) * unit, top = (r.y + (drag?.dy ?? 0)) * unit;
  const w = Math.max(0.1, r.w + (drag?.dw ?? 0)) * unit, h = Math.max(0.08, r.h + (drag?.dh ?? 0)) * unit;
  const f = unit / 800;
  const ui = unit / Math.max(1, screenW); // keep controls at normal size in a scaled page

  return (
    <div data-note={n.id} className={`paper-note ${active ? "on" : ""} ${drag ? "dragging" : ""}`}
      style={{ left, top, width: w, height: h, ["--note" as string]: n.color, zIndex: interactive ? 7 : 2, pointerEvents: interactive ? "auto" : "none" }}
      onPointerDown={() => interactive && onActivate()}>
      {interactive && (
        <div className="pn-grip" onPointerDown={down("move")} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Kéo để di chuyển giấy nhớ" title="Kéo để di chuyển">
          <GripHorizontal size={16 * ui} />
        </div>
      )}
      <textarea ref={ta} value={text} placeholder={interactive ? "Viết ghi chú…" : ""} readOnly={!interactive}
        style={{ fontSize: 17 * f, padding: `${22 * f}px ${12 * f}px ${10 * f}px` }}
        onChange={(e) => { setText(e.target.value); onPatch({ text: e.target.value }); }} />
      {interactive && active && (
        <div className="pn-tools" style={{ transform: `scale(${ui})` }} onPointerDown={(e) => e.stopPropagation()}>
          {STICKY_COLORS.map((c) => (
            <button key={c} className={`pn-color ${n.color === c ? "on" : ""}`} style={{ background: c }} onClick={() => onPatch({ color: c })} aria-label={`Màu ${c}`} />
          ))}
          <button className="pn-del" onClick={onDelete} aria-label="Xóa giấy nhớ" title="Xóa giấy nhớ"><Trash2 size={15} /></button>
        </div>
      )}
      {interactive && <span className="pn-size" style={{ width: 22 * ui, height: 22 * ui }} onPointerDown={down("size")} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Kéo để đổi kích thước" title="Kéo để đổi kích thước" />}
    </div>
  );
}

/** Strokes lying on a note (most of their points inside its rectangle). */
export function onNote<T extends { points: { x: number; y: number }[] }>(s: T, r: StickyRect) {
  const inside = s.points.filter((q) => q.x >= r.x && q.x <= r.x + r.w && q.y >= r.y && q.y <= r.y + r.h).length;
  return s.points.length > 0 && inside >= s.points.length * 0.6;
}

// skip redrawing when nothing it shows has changed (e.g. while writing by hand)
export default memo(StickyLayer);
