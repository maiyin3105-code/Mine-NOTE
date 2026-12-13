"use client";
import { useRef, useState } from "react";
import { ImagePlus, Trash2, Shuffle } from "lucide-react";
import { COVERS } from "@/lib/notebooks";
import { PATTERNS, PATTERN_COVERS, designBg, designOf, encodeDesign, type CoverDesign, type PatternKind } from "@/lib/covers";
import { ColorChip, SpectrumButton } from "./ColorPicker";
import { readImage } from "./ObjectLayer";

type Tab = "plain" | "pattern" | "design";

const tabOf = (cover: string): Tab => (cover.startsWith("design:") ? "design" : cover.startsWith("pat-") ? "pattern" : "plain");

const swatchStyle = (bg: string, on: boolean): React.CSSProperties => ({
  width: 40, height: 54, borderRadius: "3px 8px 8px 3px", background: bg, cursor: "pointer", flexShrink: 0,
  border: on ? "2px solid var(--ink)" : "1px solid var(--line)", boxShadow: on ? "0 0 0 2px var(--surface) inset" : undefined,
});

const BRIGHT = ["#ff6b8b", "#ffb35c", "#ffe066", "#8ce99a", "#5ab0e6", "#b197fc", "#ff8fab", "#63e6be", "#2b2d6e", "#fff6f0"];

/** Pick a notebook cover: plain colours, ready-made patterns, or design your own. */
export default function CoverPicker({ value, onChange }: { value: string; onChange: (cover: string) => void }) {
  const [tab, setTab] = useState<Tab>(() => tabOf(value));
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="seg">
        <button className={tab === "plain" ? "on" : ""} onClick={() => setTab("plain")}>Màu trơn</button>
        <button className={tab === "pattern" ? "on" : ""} onClick={() => setTab("pattern")}>Hoạ tiết</button>
        <button className={tab === "design" ? "on" : ""} onClick={() => setTab("design")}>Tự thiết kế</button>
      </div>
      {tab === "plain" && (
        <div className="row wrap" style={{ gap: 8 }}>
          {COVERS.map((c) => (
            <button key={c.id} title={c.name} aria-label={`Bìa ${c.name}`} onClick={() => onChange(c.id)} style={swatchStyle(c.bg, value === c.id)} />
          ))}
          <SpectrumButton size={40} value={value.startsWith("custom:") ? value.slice(7) : "#7a5c8a"} title="Màu bìa riêng" onChange={(c) => onChange(`custom:${c}`)} />
        </div>
      )}
      {tab === "pattern" && (
        <div className="row wrap" style={{ gap: 8 }}>
          {PATTERN_COVERS.map((c) => (
            <button key={c.id} title={c.name} aria-label={`Bìa ${c.name}`} onClick={() => onChange(c.id)} style={swatchStyle(designBg(c.d), value === c.id)} />
          ))}
          <p className="tiny muted" style={{ width: "100%", margin: "2px 0 0" }}>Muốn đổi màu một mẫu: chọn mẫu rồi bấm “Tự thiết kế”.</p>
        </div>
      )}
      {tab === "design" && <CoverDesigner value={value} onChange={onChange} />}
    </div>
  );
}

function CoverDesigner({ value, onChange }: { value: string; onChange: (cover: string) => void }) {
  // start from the cover chosen now (a pattern preset or your own), else a cheerful default
  const d: CoverDesign = designOf(value) ?? { p: "dots", bg: "#ff8fab", fg: "#ffffff", o: 0.8 };
  const set = (p: Partial<CoverDesign>) => onChange(encodeDesign({ ...d, ...p }));
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const shuffle = () => {
    const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    const p = pick(PATTERNS.filter((x) => x.id !== "none")).id;
    const bg = pick(BRIGHT);
    let fg = pick(BRIGHT);
    if (fg === bg) fg = "#ffffff";
    onChange(encodeDesign({ p, bg, bg2: Math.random() < 0.4 ? pick(BRIGHT) : undefined, fg, s: +(0.7 + Math.random()).toFixed(2), o: +(0.5 + Math.random() * 0.5).toFixed(2) }));
  };

  return (
    <div className="col" style={{ gap: 12 }}>
      {!d.img && (
        <div className="cover-patterns">
          {PATTERNS.map((p) => (
            <button key={p.id} className={`cover-pat ${d.p === p.id ? "on" : ""}`} onClick={() => set({ p: p.id as PatternKind })} title={p.name}>
              <span style={{ background: designBg({ ...d, p: p.id as PatternKind, s: Math.min(1, d.s ?? 1) * 0.6 }) }} />
              <small>{p.name}</small>
            </button>
          ))}
        </div>
      )}
      <div className="row wrap" style={{ gap: 14 }}>
        <div className="cover-ctl">Nền<ColorChip value={d.bg} onChange={(c) => set({ bg: c })} title="Màu nền bìa" quick={BRIGHT} /></div>
        <div className="cover-ctl">Nền 2 (chuyển màu)
          <ColorChip value={d.bg2 ?? ""} onChange={(c) => set({ bg2: c })} title="Màu nền thứ hai" quick={BRIGHT} onClear={() => set({ bg2: undefined })} />
        </div>
        {!d.img && <div className="cover-ctl">Hoạ tiết<ColorChip value={d.fg} onChange={(c) => set({ fg: c })} title="Màu hoạ tiết" quick={BRIGHT} /></div>}
        <div className="cover-ctl">Chữ tên sổ
          <ColorChip value={d.ink ?? ""} onChange={(c) => set({ ink: c })} title="Màu chữ tên sổ" quick={["#ffffff", "#3a2620", "#2b2d6e", "#c2185b"]} onClear={() => set({ ink: undefined })} />
        </div>
      </div>
      {!d.img && d.p !== "none" && (
        <div className="grid g2" style={{ gap: 12 }}>
          <label className="field small">Cỡ hoạ tiết
            <input type="range" min={0.5} max={2.5} step={0.05} value={d.s ?? 1} onChange={(e) => set({ s: Number(e.target.value) })} />
          </label>
          <label className="field small">Độ đậm hoạ tiết
            <input type="range" min={0.1} max={1} step={0.05} value={d.o ?? 1} onChange={(e) => set({ o: Number(e.target.value) })} />
          </label>
        </div>
      )}
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="btn small" onClick={shuffle}><Shuffle size={15} /> Ngẫu nhiên</button>
        <button className="btn small" disabled={busy} onClick={() => file.current?.click()}><ImagePlus size={15} /> {d.img ? "Đổi ảnh bìa" : "Dùng ảnh của bạn"}</button>
        {d.img && <button className="btn small ghost" onClick={() => set({ img: undefined })}><Trash2 size={15} /> Bỏ ảnh</button>}
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          try { const { src } = await readImage(f, 700, true); set({ img: src }); } catch { alert("Không mở được ảnh này."); } finally { setBusy(false); }
        }} />
      </div>
    </div>
  );
}
