"use client";
import { RotateCcw } from "lucide-react";
import { useSettings, defaultSettings } from "@/lib/settings";
import { COVERS, TEMPLATES } from "@/lib/notebooks";
import { Cover } from "@/components/shared";
import { Toggle } from "@/components/ui";
import { Row, Slider, ColorField } from "./Row";

const PAPERS: { id: string; name: string; color: string }[] = [
  { id: "", name: "Theo chủ đề", color: "var(--paper)" },
  { id: "#fffdf8", name: "Ngà", color: "#fffdf8" },
  { id: "#ffffff", name: "Trắng", color: "#ffffff" },
  { id: "#f8f0dc", name: "Kem", color: "#f8f0dc" },
  { id: "#f1f5ee", name: "Bạc hà", color: "#f1f5ee" },
  { id: "#fdf2f4", name: "Hồng", color: "#fdf2f4" },
  { id: "#eef4fa", name: "Xanh nhạt", color: "#eef4fa" },
  { id: "#f2f2f0", name: "Xám", color: "#f2f2f0" },
];

const tplBg: Record<string, string> = {
  blank: "none",
  lined: "repeating-linear-gradient(transparent 0 9px, rgba(82,107,121,.25) 9px 10px)",
  dotted: "radial-gradient(rgba(82,107,121,.4) 1px, transparent 1.2px) 0 0 / 10px 10px",
  grid: "linear-gradient(rgba(82,107,121,.18) 1px, transparent 1px) 0 0 / 10px 10px, linear-gradient(90deg, rgba(82,107,121,.18) 1px, transparent 1px) 0 0 / 10px 10px",
  cornell: "linear-gradient(90deg, transparent 32%, rgba(128,91,69,.35) 32%, rgba(128,91,69,.35) 33%, transparent 33%), linear-gradient(transparent 78%, rgba(128,91,69,.35) 78%, rgba(128,91,69,.35) 80%, transparent 80%)",
  study: "linear-gradient(90deg, transparent 12%, rgba(163,93,68,.3) 12%, rgba(163,93,68,.3) 13%, transparent 13%), repeating-linear-gradient(transparent 0 9px, rgba(82,107,121,.2) 9px 10px)",
};

export default function NotebookPrefs() {
  const { settings: s, update } = useSettings();
  const custom = s.defaultCover.startsWith("custom:");
  const setArr = (key: "penColors" | "highlightColors", i: number, v: string) => { const a = [...s[key]]; a[i] = v; update({ [key]: a }); };

  return (
    <div className="col" style={{ gap: "var(--gap)" }}>
      <section className="card pad-l">
        <h2 style={{ marginBottom: 4 }}>Bìa & mẫu trang mặc định</h2>
        <p className="small soft" style={{ marginTop: 0 }}>Dùng khi bạn tạo sổ tay mới. Sổ tay đã có vẫn giữ nguyên.</p>
        <div className="row wrap" style={{ gap: 18, alignItems: "flex-start" }}>
          <div style={{ width: 120 }}><Cover nb={{ title: "Sổ tay mới", cover: s.defaultCover }} /></div>
          <div className="grow col" style={{ gap: 10, minWidth: 240 }}>
            <div className="row wrap" style={{ gap: 8 }}>
              {COVERS.map((c) => (
                <button key={c.id} title={c.name} aria-label={`Bìa ${c.name}`} onClick={() => update({ defaultCover: c.id })}
                  style={{ width: 40, height: 54, borderRadius: "3px 8px 8px 3px", background: c.bg, border: s.defaultCover === c.id ? "2px solid var(--ink)" : "1px solid var(--line)", cursor: "pointer" }} />
              ))}
            </div>
            <Row title="Màu bìa riêng">
              <ColorField label="Màu bìa riêng" value={custom ? s.defaultCover.slice(7) : "#7a5c8a"} onChange={(v) => update({ defaultCover: `custom:${v}` })} />
            </Row>
          </div>
        </div>
        <div className="field-title" style={{ marginTop: 18 }}>Mẫu trang</div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(118px, 1fr))", gap: 10 }}>
          {TEMPLATES.map((t) => (
            <button key={t.id} className={`tpl-card ${s.defaultTemplate === t.id ? "on" : ""}`} onClick={() => update({ defaultTemplate: t.id })}>
              <div className="tpl-thumb" style={{ background: `${tplBg[t.id]}, ${s.paperColor || "var(--paper)"}` }} />
              <b className="small">{t.name}</b><span className="tiny muted">{t.desc}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card pad-l">
        <h2 style={{ marginBottom: 4 }}>Màu giấy</h2>
        <p className="small soft" style={{ marginTop: 0 }}>Nền trang sổ tay. Nên chọn màu sáng để nét bút luôn rõ.</p>
        <div className="row wrap" style={{ gap: 8 }}>
          {PAPERS.map((p) => (
            <button key={p.name} className={`bg-chip ${s.paperColor === p.id ? "on" : ""}`} onClick={() => update({ paperColor: p.id })}><span style={{ background: p.color }} />{p.name}</button>
          ))}
        </div>
        <Row title="Màu giấy tự chọn"><ColorField label="Màu giấy" value={s.paperColor || "#fffdf8"} onChange={(v) => update({ paperColor: v })} /></Row>
      </section>

      <section className="card pad-l">
        <h2 style={{ marginBottom: 4 }}>Bút & bút dạ quang</h2>
        <p className="small soft" style={{ marginTop: 0 }}>Bảng màu này xuất hiện trên thanh công cụ khi viết trong sổ tay và trên tài liệu.</p>
        <div className="field-title">Màu bút ({s.penColors.length})</div>
        <div className="row wrap" style={{ gap: 12 }}>
          {s.penColors.map((c, i) => <ColorField key={i} label={`Màu bút ${i + 1}`} value={c} onChange={(v) => setArr("penColors", i, v)} />)}
        </div>
        <div className="field-title">Độ dày nét</div>
        {(["Mảnh", "Vừa", "Đậm"] as const).map((label, i) => (
          <Row key={label} title={label}>
            <Slider label={`Độ dày ${label}`} value={s.penWidths[i]} min={0.8} max={8} step={0.2} fmt={(v) => `${v.toFixed(1)} px`}
              onChange={(v) => { const a = [...s.penWidths]; a[i] = v; update({ penWidths: a }); }} />
            <svg className="pen-preview" viewBox="0 0 120 36" aria-hidden><path d="M10 24c16-14 30 8 48-2s30-14 52 0" fill="none" stroke={s.penColors[0]} strokeWidth={s.penWidths[i]} strokeLinecap="round" /></svg>
          </Row>
        ))}
        <div className="field-title">Màu bút dạ quang ({s.highlightColors.length})</div>
        <div className="row wrap" style={{ gap: 12 }}>
          {s.highlightColors.map((c, i) => <ColorField key={i} label={`Màu dạ quang ${i + 1}`} value={c} onChange={(v) => setArr("highlightColors", i, v)} />)}
        </div>
        <Row title="Chỉ dùng bút để viết" desc="Bật: Apple Pencil viết, ngón tay cuộn trang (chống chạm nhầm lòng bàn tay). Tắt: ngón tay cũng vẽ được.">
          <Toggle on={s.penOnly} onChange={(v) => update({ penOnly: v })} label="Chỉ dùng bút" />
        </Row>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn small ghost" onClick={() => update({ penColors: defaultSettings.penColors, penWidths: defaultSettings.penWidths, highlightColors: defaultSettings.highlightColors, paperColor: "", defaultCover: defaultSettings.defaultCover, defaultTemplate: defaultSettings.defaultTemplate })}>
            <RotateCcw size={15} /> Về mặc định
          </button>
        </div>
      </section>
    </div>
  );
}
