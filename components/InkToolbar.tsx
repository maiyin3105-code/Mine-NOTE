"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pen, PenTool, Pencil, Brush, Highlighter, Eraser, Lasso, Ruler, Type } from "lucide-react";
import { useSettings } from "@/lib/settings";
import { PENS, penSpec, setRuler, toggleRuler, useRuler } from "@/lib/ink";
import type { PenKind } from "@/lib/types";
import EraserOptions from "./EraserOptions";
import { SpectrumButton } from "./ColorPicker";
import { isPen, type InkTool } from "./InkLayer";

const ICONS: Record<PenKind, typeof Pen> = { pen: Pen, fountain: PenTool, pencil: Pencil, marker: Brush, highlighter: Highlighter };

export interface Brush { color: string; size: number; opacity: number }

/** Colour, size and opacity for each pen kind, remembered in settings. */
export function useBrushes() {
  const { settings, update } = useSettings();
  const get = (k: PenKind): Brush => {
    const spec = penSpec(k);
    const saved = settings.brushes?.[k];
    return {
      color: saved?.color ?? (k === "highlighter" ? settings.highlightColors[0] : settings.penColors[0]),
      size: saved?.size ?? spec.sizes[spec.defaultSize],
      opacity: saved?.opacity ?? spec.defaultOpacity,
    };
  };
  const set = (k: PenKind, patch: Partial<Brush>) => update({ brushes: { ...settings.brushes, [k]: { ...get(k), ...patch } } });
  return { get, set };
}

/** Props to pass to <InkLayer> for the current tool. */
export function inkProps(tool: InkTool, brushes: ReturnType<typeof useBrushes>) {
  if (!isPen(tool)) return { color: "#000", size: 2, opacity: 1 };
  const b = brushes.get(tool);
  return { color: b.color, size: b.size, opacity: b.opacity };
}

interface Props {
  tool: InkTool;
  setTool: (t: InkTool) => void;
  brushes: ReturnType<typeof useBrushes>;
  /** Pen kinds hidden by the user (reader settings). */
  hide?: (k: string) => boolean;
}

/** Pens, lasso, eraser and ruler, plus colour / size / opacity of the chosen pen. */
export default function InkToolbar({ tool, setTool, brushes, hide = () => false }: Props) {
  const { settings, update } = useSettings();
  const ruler = useRuler();
  const tb = settings.textBox ?? { size: 20, color: settings.penColors[0] };
  const [pop, setPop] = useState<{ x: number; y: number } | null>(null);
  const sizeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => () => setRuler({ on: false }), []);
  useEffect(() => { if (!isPen(tool)) setPop(null); }, [tool]);

  const openPop = (el: HTMLElement | null) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPop({ x: Math.min(Math.max(12, r.left + r.width / 2 - 170), window.innerWidth - 352), y: r.bottom + 10 });
  };

  const pick = (k: PenKind, el: HTMLElement) => {
    if (tool === k) { if (pop) setPop(null); else openPop(el); return; }
    setTool(k);
  };

  const pens = PENS.filter((p) => !(p.id === "highlighter" ? hide("highlighter") : hide("pen")));
  const b = isPen(tool) ? brushes.get(tool) : null;
  const palette = tool === "highlighter" ? settings.highlightColors : settings.penColors;

  return (
    <>
      {pens.map((p) => {
        const Icon = ICONS[p.id];
        return (
          <button key={p.id} className={`btn icon small ${tool === p.id ? "on" : "ghost"}`} onClick={(e) => pick(p.id, e.currentTarget)}
            aria-label={p.name} title={tool === p.id ? `${p.name} — chạm lần nữa để chọn cỡ nét` : p.name} aria-pressed={tool === p.id}>
            <Icon size={18} />
          </button>
        );
      })}
      <button className={`btn icon small ${tool === "lasso" ? "on" : "ghost"}`} onClick={() => setTool("lasso")} aria-label="Khoanh vùng" title="Khoanh vùng: khoanh nét viết để di chuyển, sao chép, xóa" aria-pressed={tool === "lasso"}><Lasso size={18} /></button>
      <button className={`btn icon small ${tool === "text" ? "on" : "ghost"}`} onClick={() => setTool("text")} aria-label="Hộp chữ" title="Hộp chữ: chạm vào chỗ bất kỳ trên trang để gõ chữ ở đó" aria-pressed={tool === "text"}><Type size={18} /></button>
      {!hide("eraser") && <button className={`btn icon small ${tool === "eraser" ? "on" : "ghost"}`} onClick={() => setTool("eraser")} aria-label="Tẩy" title="Tẩy" aria-pressed={tool === "eraser"}><Eraser size={18} /></button>}
      <button className={`btn icon small ${ruler.on ? "on" : "ghost"}`} onClick={toggleRuler} aria-label="Thước kẻ" title="Thước kẻ: ngón tay kéo để di chuyển, hai ngón để xoay; bút vẽ dọc mép thước sẽ thẳng" aria-pressed={ruler.on}><Ruler size={18} /></button>
      {tool === "eraser" && <EraserOptions />}
      {tool === "text" && (
        <>
          <span className="sep" />
          {settings.penColors.map((c) => (
            <button key={c} className={`swatch ${tb.color === c ? "on" : ""}`} style={{ background: c }} onClick={() => update({ textBox: { ...tb, color: c } })} aria-label={`Màu chữ ${c}`} />
          ))}
          {!settings.penColors.includes(tb.color) && <span className="swatch on" style={{ background: tb.color }} />}
          <SpectrumButton value={tb.color} onChange={(c) => update({ textBox: { ...tb, color: c } })} title="Bảng màu chữ" quick={settings.penColors} />
          <div className="seg" style={{ marginLeft: 4 }}>
            {[{ v: 16, l: "Nhỏ" }, { v: 20, l: "Vừa" }, { v: 26, l: "Lớn" }, { v: 34, l: "Rất lớn" }].map((o) => (
              <button key={o.v} className={tb.size === o.v ? "on" : ""} onClick={() => update({ textBox: { ...tb, size: o.v } })}>{o.l}</button>
            ))}
          </div>
        </>
      )}
      {b && isPen(tool) && (
        <>
          <span className="sep" />
          {palette.map((c) => (
            <button key={c} className={`swatch ${b.color === c ? "on" : ""}`} style={{ background: c }} onClick={() => brushes.set(tool, { color: c })} aria-label={`Màu ${c}`} />
          ))}
          {!palette.includes(b.color) && <span className="swatch on" style={{ background: b.color }} />}
          <SpectrumButton value={b.color} onChange={(c) => brushes.set(tool, { color: c })} title={tool === "highlighter" ? "Bảng màu dạ quang" : "Bảng màu bút"} quick={palette} />
          <button ref={sizeBtn} className={`btn icon small ${pop ? "on" : "ghost"}`} onClick={() => (pop ? setPop(null) : openPop(sizeBtn.current))} aria-label="Cỡ nét và độ trong" title="Cỡ nét và độ trong">
            <span style={{ width: Math.min(22, 4 + penSpec(tool).sizes.indexOf(b.size) * 4 + 2), height: Math.min(22, 4 + penSpec(tool).sizes.indexOf(b.size) * 4 + 2), borderRadius: "50%", background: b.color, opacity: b.opacity, display: "block", outline: "1px solid var(--line-strong)" }} />
          </button>
        </>
      )}
      {pop && b && isPen(tool) && <BrushPopover kind={tool} brush={b} pos={pop} onChange={(p) => brushes.set(tool, p)} onClose={() => setPop(null)} />}
      {ruler.on && <RulerOverlay />}
    </>
  );
}

function BrushPopover({ kind, brush, pos, onChange, onClose }: { kind: PenKind; brush: Brush; pos: { x: number; y: number }; onChange: (p: Partial<Brush>) => void; onClose: () => void }) {
  const spec = penSpec(kind);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.(".toolbar")) onClose(); };
    document.addEventListener("pointerdown", on);
    return () => document.removeEventListener("pointerdown", on);
  }, [onClose]);
  const max = spec.sizes[spec.sizes.length - 1];
  return (
    <div ref={ref} className="brush-pop" style={{ left: pos.x, top: pos.y }}>
      <div className="tiny muted" style={{ marginBottom: 6 }}>{spec.name}</div>
      <div className="row" style={{ gap: 6, justifyContent: "space-between" }}>
        {spec.sizes.map((w, i) => (
          <button key={i} className={`brush-size ${brush.size === w ? "on" : ""}`} onClick={() => onChange({ size: w })} aria-label={`Cỡ ${i + 1}`}>
            <svg viewBox="0 0 48 40" width="44" height="36" aria-hidden>
              <path d="M8 30 C 14 6, 22 6, 24 20 S 34 34, 40 10" fill="none" stroke={brush.color} strokeOpacity={brush.opacity}
                strokeWidth={Math.max(1, (w / max) * (kind === "highlighter" ? 14 : 9))} strokeLinecap={kind === "highlighter" ? "butt" : "round"} />
            </svg>
          </button>
        ))}
      </div>
      <div className="opacity-track" style={{ ["--c" as string]: brush.color }}>
        <input type="range" min={0.1} max={1} step={0.05} value={brush.opacity} aria-label="Độ trong suốt" onChange={(e) => onChange({ opacity: Number(e.target.value) })} />
      </div>
      <div className="row between tiny muted"><span>Trong</span><span>{Math.round(brush.opacity * 100)}%</span><span>Đậm</span></div>
    </div>
  );
}

/** A ruler lying on the screen. One finger moves it, two fingers rotate it. Pen strokes along its edges come out straight. */
function RulerOverlay() {
  const r = useRuler();
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const elRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    // keep the ruler on screen after rotation of the iPad
    const on = () => setRuler({ cx: Math.min(r.cx, window.innerWidth - 40), cy: Math.min(r.cy, window.innerHeight - 40), length: Math.round(window.innerWidth * 0.94) });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [r.cx, r.cy]);

  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    try { elRef.current?.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: React.PointerEvent) => {
    const m = pts.current;
    const prev = m.get(e.pointerId);
    if (!prev) return;
    const before = [...m.values()].slice(0, 2).map((p) => ({ ...p }));
    m.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = [...m.values()].slice(0, 2);
    const cur = { ...r };
    if (after.length === 1) {
      cur.cx += e.clientX - prev.x;
      cur.cy += e.clientY - prev.y;
    } else {
      const mid = (p: { x: number; y: number }[]) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 });
      const ang = (p: { x: number; y: number }[]) => (Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) * 180) / Math.PI;
      const m0 = mid(before), m1 = mid(after);
      cur.cx += m1.x - m0.x;
      cur.cy += m1.y - m0.y;
      let a = r.angle + ang(after) - ang(before);
      a = ((a % 360) + 360) % 360;
      cur.angle = a;
    }
    setRuler({ cx: cur.cx, cy: cur.cy, angle: cur.angle });
  };
  const up = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    // snap to 0 / 45 / 90… when close
    if (!pts.current.size) {
      const near = Math.round(r.angle / 45) * 45;
      if (Math.abs(near - r.angle) < 3) setRuler({ angle: near % 360 });
    }
  };
  const shown = Math.round(((r.angle + 180) % 180)) % 180;

  return (
    <div ref={elRef} className="ruler" role="slider" aria-label="Thước kẻ" aria-valuenow={shown}
      style={{ left: r.cx - r.length / 2, top: r.cy - r.thick / 2, width: r.length, height: r.thick, transform: `rotate(${r.angle}deg)` }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onDoubleClick={() => setRuler({ angle: 0 })}>
      <span className="ruler-angle">{shown}°</span>
    </div>
  );
}
