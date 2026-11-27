"use client";
import { useEffect, useState, type ReactNode } from "react";

export function Row({ title, desc, children, stack }: { title: string; desc?: ReactNode; children: ReactNode; stack?: boolean }) {
  return (
    <div className={`set-row ${stack ? "stack" : ""}`}>
      <div className="set-label"><div style={{ fontWeight: 500 }}>{title}</div>{desc && <div className="small muted">{desc}</div>}</div>
      <div className="set-control">{children}</div>
    </div>
  );
}

export function Slider({ value, min, max, step, onChange, fmt, label }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string; label: string }) {
  return (
    <div className="slider">
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="slider-val">{fmt ? fmt(value) : value}</span>
    </div>
  );
}

export function ColorField({ value, onChange, label, onReset, changed }: { value: string; onChange: (v: string) => void; label: string; onReset?: () => void; changed?: boolean }) {
  return (
    <span className="color-field">
      <label className="color-swatch" style={{ background: value }} title={label}>
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      </label>
      <HexInput value={value} onChange={onChange} label={label} />
      {changed && onReset && <button className="btn small ghost" onClick={onReset} title="Về màu của chủ đề">Gốc</button>}
    </span>
  );
}

function HexInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [t, setT] = useState(value);
  useEffect(() => setT(value), [value]);
  return (
    <input className="input hex" value={t} spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label={`${label} (mã màu)`}
      onChange={(e) => { const v = e.target.value.trim(); setT(v); const full = v.startsWith("#") ? v : `#${v}`; if (/^#[0-9a-f]{6}$/i.test(full)) onChange(full.toLowerCase()); }}
      onBlur={() => setT(value)} />
  );
}
