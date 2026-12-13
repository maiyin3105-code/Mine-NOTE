"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, X } from "lucide-react";

/* ------------------------------------------------------------------ */
/* Colour helpers                                                       */
/* ------------------------------------------------------------------ */

export function hsvToHex(h: number, s: number, v: number) {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  const to = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return `#${to(f(5))}${to(f(3))}${to(f(1))}`;
}

export function hexToHsv(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max];
}

export function hslToHex(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c);

/** 12 hues × 6 shades, plus a row of greys: a full spectrum of ready colours. */
export const SPECTRUM: string[][] = (() => {
  const hues = [0, 20, 35, 48, 60, 90, 140, 170, 195, 215, 260, 300, 330];
  const shades: [number, number][] = [[0.9, 0.9], [0.85, 0.78], [0.8, 0.64], [0.75, 0.5], [0.7, 0.38], [0.65, 0.26]];
  const rows = shades.map(([s, l]) => hues.map((h) => hslToHex(h, s, l)));
  const greys = ["#ffffff", "#f2f0ec", "#dcd8d2", "#bdb7af", "#9b948b", "#7a736b", "#5b5550", "#3f3a36", "#2a2623", "#1a1715", "#000000", "#2f201b", "#4b3028"];
  return [...rows, greys];
})();

const RECENT_KEY = "mine-note:recent-colors";
export function recentColors(): string[] {
  try { return (JSON.parse(localStorage.getItem(RECENT_KEY) || "[]") as string[]).filter(isHex).slice(0, 13); } catch { return []; }
}
export function pushRecent(c: string) {
  if (!isHex(c)) return;
  try {
    const l = [c.toLowerCase(), ...recentColors().filter((x) => x.toLowerCase() !== c.toLowerCase())].slice(0, 13);
    localStorage.setItem(RECENT_KEY, JSON.stringify(l));
  } catch { /* storage full or blocked */ }
}

/* ------------------------------------------------------------------ */
/* Popover                                                              */
/* ------------------------------------------------------------------ */

interface PopProps {
  value: string;
  onChange: (c: string) => void;
  /** Element the popover hangs under. */
  anchor: HTMLElement | null;
  onClose: () => void;
  title?: string;
  /** Extra quick colours shown on top (e.g. the user's saved pen colours). */
  quick?: string[];
  /** Show a "no colour" button (e.g. remove highlight). */
  onClear?: () => void;
  clearLabel?: string;
}

/**
 * Colour spectrum: ready swatches across every hue, a saturation/brightness square with a hue
 * slider for any colour in between, a hex field and the colours used lately.
 */
export function ColorPopover({ value, onChange, anchor, onClose, title = "Chọn màu", quick, onClear, clearLabel = "Bỏ màu" }: PopProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [hsv, setHsv] = useState<[number, number, number]>(() => hexToHsv(isHex(value) ? value : "#c0392b"));
  const [hex, setHex] = useState(isHex(value) ? value : "");
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [recent] = useState(recentColors);
  const last = useRef(value);

  useLayoutEffect(() => {
    const W = 312, H = 470;
    const r = anchor?.getBoundingClientRect() ?? { left: window.innerWidth / 2 - W / 2, bottom: 80, top: 80, width: 0 };
    let top = r.bottom + 8;
    if (top + H > window.innerHeight - 8) top = Math.max(8, r.top - H - 8);
    if (top + H > window.innerHeight - 8) top = Math.max(8, window.innerHeight - H - 8);
    const left = Math.min(Math.max(8, r.left + r.width / 2 - W / 2), window.innerWidth - W - 8);
    setPos({ left, top });
  }, [anchor]);

  useEffect(() => {
    const on = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor?.contains(t)) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", on, true);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", on, true); document.removeEventListener("keydown", key); };
  }, [anchor, onClose]);

  // remember the colour actually chosen when the popover goes away
  useEffect(() => () => pushRecent(last.current), []);

  const emit = (c: string, keepHsv = false) => {
    last.current = c;
    setHex(c);
    if (!keepHsv) setHsv(hexToHsv(c));
    onChange(c);
  };
  const fromHsv = (h: number, s: number, v: number) => { setHsv([h, s, v]); emit(hsvToHex(h, s, v), true); };

  const square = useRef<HTMLDivElement>(null);
  const hue = useRef<HTMLDivElement>(null);
  const dragSquare = (e: React.PointerEvent) => {
    const el = square.current;
    if (!el) return;
    if (e.type === "pointerdown") { try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
    else if (!el.hasPointerCapture?.(e.pointerId)) return;
    const r = el.getBoundingClientRect();
    const s = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const v = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    fromHsv(hsv[0], s, v);
  };
  const dragHue = (e: React.PointerEvent) => {
    const el = hue.current;
    if (!el) return;
    if (e.type === "pointerdown") { try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
    else if (!el.hasPointerCapture?.(e.pointerId)) return;
    const r = el.getBoundingClientRect();
    const h = Math.min(359.9, Math.max(0, ((e.clientX - r.left) / r.width) * 360));
    fromHsv(h, hsv[1] || 0.8, hsv[2] || 0.8);
  };

  const sw = (c: string, i: number) => (
    <button key={`${c}-${i}`} className={`cp-sw ${value.toLowerCase() === c.toLowerCase() ? "on" : ""}`} style={{ background: c }}
      onMouseDown={(e) => e.preventDefault()} onClick={() => emit(c)} aria-label={`Màu ${c}`} title={c} />
  );

  if (typeof document === "undefined") return null;
  return createPortal(
    <div ref={ref} className="color-pop" style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0 }} onMouseDown={(e) => { if ((e.target as HTMLElement).tagName !== "INPUT") e.preventDefault(); }}>
      <div className="row between" style={{ marginBottom: 8 }}>
        <span className="small" style={{ fontWeight: 600 }}>{title}</span>
        <button className="btn icon small ghost" onClick={onClose} aria-label="Đóng"><X size={16} /></button>
      </div>
      {quick && quick.length > 0 && <div className="cp-row">{quick.map(sw)}</div>}
      <div className="cp-grid">{SPECTRUM.flat().map(sw)}</div>
      <div ref={square} className="cp-square" style={{ background: hsvToHex(hsv[0], 1, 1) }}
        onPointerDown={dragSquare} onPointerMove={dragSquare} aria-label="Độ đậm và độ sáng">
        <span className="cp-knob" style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%`, background: hsvToHex(...hsv) }} />
      </div>
      <div ref={hue} className="cp-hue" onPointerDown={dragHue} onPointerMove={dragHue} aria-label="Sắc màu">
        <span className="cp-knob" style={{ left: `${(hsv[0] / 360) * 100}%`, top: "50%", background: hsvToHex(hsv[0], 1, 1) }} />
      </div>
      <div className="row" style={{ gap: 8, marginTop: 10 }}>
        <span className="cp-preview" style={{ background: isHex(hex) ? hex : value }} />
        <input className="input" style={{ minHeight: 34, fontSize: 15, padding: "0 10px", flex: 1 }} value={hex} placeholder="#rrggbb" aria-label="Mã màu"
          onChange={(e) => { let v = e.target.value.trim(); if (v && !v.startsWith("#")) v = `#${v}`; setHex(v); if (isHex(v)) { last.current = v; setHsv(hexToHsv(v)); onChange(v); } }} />
        {onClear && <button className="btn small ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => { onClear(); onClose(); }}>{clearLabel}</button>}
      </div>
      {recent.length > 0 && (
        <>
          <div className="tiny muted" style={{ margin: "10px 0 4px" }}>Dùng gần đây</div>
          <div className="cp-row">{recent.map(sw)}</div>
        </>
      )}
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* Ready-made buttons                                                   */
/* ------------------------------------------------------------------ */

/** A "+" button with a rainbow ring that opens the colour spectrum. */
export function SpectrumButton({ value, onChange, title = "Bảng màu", quick, onClear, size = 28, className = "" }: {
  value: string; onChange: (c: string) => void; title?: string; quick?: string[]; onClear?: () => void; size?: number; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={btn} className={`spectrum-btn ${className}`} style={{ width: size, height: size }} onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)} aria-label={title} title={title} aria-expanded={open}>
        <span style={{ background: isHex(value) ? value : "var(--surface)" }}><Plus size={Math.round(size * 0.5)} /></span>
      </button>
      {open && <ColorPopover value={value} onChange={onChange} anchor={btn.current} onClose={() => setOpen(false)} title={title} quick={quick} onClear={onClear} />}
    </>
  );
}

/** A swatch showing the current colour; tapping it opens the spectrum. */
export function ColorChip({ value, onChange, title = "Chọn màu", quick, onClear, children, className = "" }: {
  value: string; onChange: (c: string) => void; title?: string; quick?: string[]; onClear?: () => void; children?: React.ReactNode; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={btn} className={`color-chip ${className}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)} aria-label={title} title={title} aria-expanded={open}>
        {children ?? <span className={`color-chip-dot ${value ? "" : "empty"}`} style={value ? { background: value } : undefined} />}
      </button>
      {open && <ColorPopover value={value} onChange={onChange} anchor={btn.current} onClose={() => setOpen(false)} title={title} quick={quick} onClear={onClear} />}
    </>
  );
}
