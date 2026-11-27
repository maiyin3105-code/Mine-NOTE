"use client";
import { ArrowDown, ArrowUp, Eye, EyeOff, RotateCcw } from "lucide-react";
import { useSettings, defaultSettings, DASH_WIDGETS, READER_TOOLS, NOTEBOOK_TOOLS, type DashWidget } from "@/lib/settings";
import { Seg, Toggle } from "@/components/ui";
import { Row } from "./Row";

const NAV_ITEMS: { href: string; label: string }[] = [
  { href: "/documents", label: "Tài liệu của tôi" },
  { href: "/books", label: "Sổ tay của tôi" },
  { href: "/tutor", label: "AI Tutor" },
  { href: "/practice", label: "Luyện tập" },
  { href: "/library", label: "Smart Library" },
  { href: "/progress", label: "Tiến độ" },
];

export default function WorkspacePrefs() {
  const { settings: s, update } = useSettings();
  const toggleIn = (key: "hiddenNav" | "hiddenReaderTools" | "hiddenNotebookTools", v: string) =>
    update({ [key]: s[key].includes(v) ? s[key].filter((x) => x !== v) : [...s[key], v] });

  const dash = s.dashboard;
  const setDash = (d: DashWidget[]) => update({ dashboard: d });
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= dash.length) return;
    const d = [...dash];
    [d[i], d[j]] = [d[j], d[i]];
    setDash(d);
  };
  const patch = (i: number, p: Partial<DashWidget>) => setDash(dash.map((w, k) => (k === i ? { ...w, ...p } : w)));

  return (
    <div className="col" style={{ gap: "var(--gap)" }}>
      <section className="card pad-l">
        <h2 style={{ marginBottom: 4 }}>Bố cục</h2>
        <Row title="Mật độ hiển thị" desc="Gọn: thấy nhiều nội dung hơn. Thoáng: nhiều khoảng trắng, dễ chạm.">
          <Seg value={s.density} onChange={(v) => update({ density: v })} options={[{ value: "compact", label: "Gọn" }, { value: "comfortable", label: "Vừa" }, { value: "spacious", label: "Thoáng" }]} />
        </Row>
      </section>

      <section className="card pad-l">
        <h2 style={{ marginBottom: 4 }}>Thanh bên (menu)</h2>
        <p className="small soft" style={{ marginTop: 0 }}>Ẩn những mục bạn ít dùng. Trang chủ và Cài đặt luôn hiển thị.</p>
        {NAV_ITEMS.map((n) => (
          <Row key={n.href} title={n.label}><Toggle on={!s.hiddenNav.includes(n.href)} onChange={() => toggleIn("hiddenNav", n.href)} label={`Hiện ${n.label}`} /></Row>
        ))}
        <Row title="Khẩu hiệu dưới tên ứng dụng"><Toggle on={s.sidebarTagline} onChange={(v) => update({ sidebarTagline: v })} label="Khẩu hiệu" /></Row>
        <Row title="Lời nhắc sao lưu cuối thanh bên"><Toggle on={s.sidebarFooter} onChange={(v) => update({ sidebarFooter: v })} label="Lời nhắc sao lưu" /></Row>
      </section>

      <section className="card pad-l">
        <h2 style={{ marginBottom: 4 }}>Trang chủ</h2>
        <p className="small soft" style={{ marginTop: 0 }}>Chọn mục muốn thấy, sắp xếp thứ tự bằng mũi tên và chọn cột (cột chính rộng, cột phụ hẹp).</p>
        {dash.map((w, i) => (
          <div key={w.id} className={`widget-row ${w.visible ? "" : "off"}`}>
            <button className="btn icon small ghost" onClick={() => patch(i, { visible: !w.visible })} aria-label={w.visible ? "Ẩn" : "Hiện"} title={w.visible ? "Đang hiện" : "Đang ẩn"}>{w.visible ? <Eye size={17} /> : <EyeOff size={17} />}</button>
            <span className="grow small" style={{ fontWeight: 500 }}>{DASH_WIDGETS[w.id]}</span>
            <Seg value={w.col} onChange={(v) => patch(i, { col: v })} options={[{ value: "main", label: "Chính" }, { value: "side", label: "Phụ" }]} />
            <button className="btn icon small ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Lên"><ArrowUp size={16} /></button>
            <button className="btn icon small ghost" onClick={() => move(i, 1)} disabled={i === dash.length - 1} aria-label="Xuống"><ArrowDown size={16} /></button>
          </div>
        ))}
        <button className="btn small ghost" style={{ marginTop: 10 }} onClick={() => setDash(defaultSettings.dashboard)}><RotateCcw size={15} /> Bố cục mặc định</button>
      </section>

      <section className="card pad-l">
        <h2 style={{ marginBottom: 4 }}>Thanh công cụ</h2>
        <div className="field-title">Khi đọc tài liệu</div>
        <div className="row wrap" style={{ gap: 6 }}>
          {Object.entries(READER_TOOLS).map(([id, label]) => (
            <button key={id} className={`chip ${s.hiddenReaderTools.includes(id) ? "" : "on"}`} onClick={() => toggleIn("hiddenReaderTools", id)} aria-pressed={!s.hiddenReaderTools.includes(id)}>{label}</button>
          ))}
        </div>
        <div className="field-title">Khi gõ trong sổ tay</div>
        <div className="row wrap" style={{ gap: 6 }}>
          {Object.entries(NOTEBOOK_TOOLS).map(([id, label]) => (
            <button key={id} className={`chip ${s.hiddenNotebookTools.includes(id) ? "" : "on"}`} onClick={() => toggleIn("hiddenNotebookTools", id)} aria-pressed={!s.hiddenNotebookTools.includes(id)}>{label}</button>
          ))}
        </div>
        <p className="tiny muted" style={{ marginBottom: 0 }}>Mục được tô đậm là đang hiện. Chạm để ẩn hoặc hiện.</p>
      </section>
    </div>
  );
}
