"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, RotateCcw, Undo2, Palette as PaletteIcon, Type, BookOpenText, AlertTriangle, Sparkles, GraduationCap, FileText, BookOpen, Home } from "lucide-react";
import { useSettings, defaultSettings, APPEARANCE_KEYS, type Settings } from "@/lib/settings";
import { THEME_PRESETS, PALETTE_FIELDS, UI_FONTS, READ_FONTS, DISPLAY_FONTS, READING_BGS, checkPalette, fixContrast, presetOf, type Palette } from "@/lib/theme";
import { applyAppearance, paletteOf } from "@/lib/appearance";
import { Seg, Toggle } from "@/components/ui";
import { Row, Slider, ColorField } from "./Row";

type Draft = Pick<Settings, (typeof APPEARANCE_KEYS)[number]>;
const pick = (s: Settings): Draft => Object.fromEntries(APPEARANCE_KEYS.map((k) => [k, s[k]])) as Draft;
const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

type Section = "theme" | "colors" | "type" | "reading";

export default function ThemeStudio() {
  const { settings, update } = useSettings();
  const [draft, setDraft] = useState<Draft>(() => pick(settings));
  const [section, setSection] = useState<Section>("theme");
  const [flash, setFlash] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const saved = pick(settings);
  const dirty = !same(draft, saved);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  // Keep the draft in sync when saved settings change (first load, or changes made in another tab)
  // as long as the user has not started editing.
  const savedKey = JSON.stringify(saved);
  const prevSaved = useRef(savedKey);
  useEffect(() => {
    setDraft((d) => (JSON.stringify(d) === prevSaved.current ? pick(settings) : d));
    prevSaved.current = savedKey;
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [savedKey]);

  const full = useMemo(() => ({ ...settings, ...draft }) as Settings, [settings, draft]);
  useEffect(() => { if (previewRef.current) applyAppearance(full, previewRef.current); }, [full]);

  const pal = paletteOf(full);
  const checks = checkPalette(pal);
  const failing = checks.filter((c) => !c.ok);
  const fixedNeeded = failing.length > 0;

  const apply = () => { update(draft); setFlash("Đã áp dụng giao diện mới."); setTimeout(() => setFlash(null), 2500); };
  const cancel = () => setDraft(saved);
  const reset = () => setDraft(pick(defaultSettings));

  const colorOf = (k: keyof Omit<Palette, "tone">) => (k === "paper" && draft.paperColor) ? draft.paperColor : ((draft.custom as Palette)[k] ?? presetOf(draft.themeId).palette[k]);
  const setColor = (k: keyof Omit<Palette, "tone">, v: string | null) => {
    if (k === "paper") { set({ paperColor: v ?? "" }); return; }
    const c = { ...draft.custom } as Partial<Palette>;
    if (v === null) delete c[k]; else c[k] = v;
    set({ custom: c });
  };

  return (
    <div className="studio">
      <div className="studio-head">
        <div className="grow">
          <h2 style={{ margin: "2px 0 4px" }}>Theme Studio</h2>
          <p className="small soft" style={{ margin: 0 }}>Chọn chủ đề, chỉnh màu và kiểu chữ, xem trước ngay bên cạnh rồi bấm Áp dụng.</p>
        </div>
      </div>

      <div className="studio-grid">
        <div className="studio-controls card">
          <div className="studio-tabs">
            {([["theme", "Chủ đề", PaletteIcon], ["colors", "Màu sắc", Sparkles], ["type", "Kiểu chữ", Type], ["reading", "Đọc", BookOpenText]] as const).map(([id, label, Icon]) => (
              <button key={id} className={section === id ? "on" : ""} onClick={() => setSection(id)}><Icon size={16} /> {label}</button>
            ))}
          </div>

          {section === "theme" && (
            <div className="theme-grid">
              {THEME_PRESETS.map((t) => {
                const on = draft.themeId === t.id && Object.keys(draft.custom).length === 0;
                const p = t.palette;
                return (
                  <button key={t.id} className={`theme-card ${draft.themeId === t.id ? "on" : ""}`} onClick={() => set({ themeId: t.id, custom: {} })} aria-pressed={on}>
                    <div className="theme-mini" style={{ background: p.bg, color: p.ink }}>
                      <div className="tm-side" style={{ background: p.surface, borderColor: p.ink + "18" }}><i style={{ background: p.accent2 }} /><i /><i /></div>
                      <div className="tm-body">
                        <b style={{ color: p.ink }}>Aa</b>
                        <span style={{ background: p.inkSoft }} /><span style={{ background: p.inkSoft, width: "60%" }} />
                        <em style={{ background: p.accent }} />
                      </div>
                    </div>
                    <div className="theme-meta"><b>{t.name}</b><span className="tiny muted">{t.desc}</span></div>
                    {draft.themeId === t.id && <span className="theme-check"><Check size={14} /></span>}
                  </button>
                );
              })}
            </div>
          )}

          {section === "colors" && (
            <div>
              <p className="small soft" style={{ marginTop: 0 }}>Bắt đầu từ chủ đề <b>{presetOf(draft.themeId).name}</b>. Chạm vào ô màu để đổi; “Gốc” trả về màu của chủ đề.</p>
              {PALETTE_FIELDS.map((f) => {
                const changed = f.key === "paper" ? !!draft.paperColor : (draft.custom as Palette)[f.key] !== undefined;
                return (
                  <Row key={f.key} title={f.label} desc={f.desc}>
                    <ColorField value={colorOf(f.key)} label={f.label} changed={changed} onChange={(v) => setColor(f.key, v)} onReset={() => setColor(f.key, null)} />
                  </Row>
                );
              })}
              <Row title="Tự giữ chữ dễ đọc" desc="Tự chỉnh nhẹ màu chữ khi màu bạn chọn quá nhạt so với nền (chuẩn WCAG).">
                <Toggle on={draft.autoContrast} onChange={(v) => set({ autoContrast: v })} label="Tự giữ chữ dễ đọc" />
              </Row>
              <div className="contrast-list">
                {checks.map((c) => (
                  <div key={c.label} className={`contrast-item ${c.ok ? "ok" : "bad"}`}>
                    {c.ok ? <Check size={14} /> : <AlertTriangle size={14} />}
                    <span className="grow">{c.label}</span>
                    <span className="tiny">{c.ratio.toFixed(1)} : 1 {c.ok ? "" : `(cần ${c.min})`}</span>
                  </div>
                ))}
              </div>
              {fixedNeeded && (
                <div className="notice gold small" style={{ marginTop: 10 }}>
                  <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                  <div className="grow">{draft.autoContrast
                    ? "Một vài màu hơi nhạt. Ứng dụng đang tự đậm chữ lên để vẫn dễ đọc (xem bên phải)."
                    : "Một vài màu khó đọc. Bật “Tự giữ chữ dễ đọc” hoặc bấm nút bên cạnh để sửa màu."}</div>
                  {!draft.autoContrast && (
                    <button className="btn small" onClick={() => { const f = fixContrast(pal); set({ custom: { ...draft.custom, ink: f.ink, inkSoft: f.inkSoft, accent: f.accent } }); }}>Sửa màu</button>
                  )}
                </div>
              )}
            </div>
          )}

          {section === "type" && (
            <div>
              <div className="field-title">Phông chữ giao diện</div>
              <div className="font-grid">
                {UI_FONTS.map((f) => (
                  <button key={f.id} className={`font-card ${draft.uiFont === f.id ? "on" : ""}`} onClick={() => set({ uiFont: f.id })}>
                    <span style={{ fontFamily: f.css, fontSize: 20 }}>Aa Học tập</span><b>{f.name}</b><span className="tiny muted">{f.note}</span>
                  </button>
                ))}
              </div>
              <div className="field-title">Phông chữ đọc (tài liệu, AI, sổ tay)</div>
              <div className="font-grid">
                {READ_FONTS.map((f) => (
                  <button key={f.id} className={`font-card ${draft.readFontFamily === f.id ? "on" : ""}`} onClick={() => set({ readFontFamily: f.id })}>
                    <span style={{ fontFamily: f.css, fontSize: 18 }}>Giá trị hiện tại</span><b>{f.name}</b><span className="tiny muted">{f.note}</span>
                  </button>
                ))}
              </div>
              <div className="field-title">Phông tiêu đề</div>
              <div className="font-grid">
                {DISPLAY_FONTS.map((f) => (
                  <button key={f.id} className={`font-card ${draft.displayFont === f.id ? "on" : ""}`} onClick={() => set({ displayFont: f.id })}>
                    <span style={{ fontFamily: f.css, fontSize: 22, fontWeight: 600 }}>Tài chính</span><b>{f.name}</b><span className="tiny muted">{f.note}</span>
                  </button>
                ))}
              </div>
              <Row title="Cỡ giao diện" desc="Phóng to/thu nhỏ toàn bộ nút và chữ.">
                <Seg value={String(draft.uiScale)} onChange={(v) => set({ uiScale: Number(v) })} options={[{ value: "0.92", label: "Nhỏ" }, { value: "1", label: "Vừa" }, { value: "1.08", label: "Lớn" }, { value: "1.16", label: "Rất lớn" }]} />
              </Row>
              <Row title="Cỡ chữ đọc"><Slider label="Cỡ chữ đọc" value={draft.readingFont} min={14} max={28} step={1} onChange={(v) => set({ readingFont: v })} fmt={(v) => `${v}px`} /></Row>
              <Row title="Độ đậm chữ đọc" desc="Đậm hơn giúp dễ đọc trên nền sáng chói.">
                <Slider label="Độ đậm" value={draft.readWeight} min={300} max={600} step={50} onChange={(v) => set({ readWeight: v })} fmt={(v) => ({ 300: "Mảnh", 350: "Nhẹ", 400: "Thường", 450: "Vừa", 500: "Đậm vừa", 550: "Đậm", 600: "Rất đậm" } as Record<number, string>)[v] ?? String(v)} />
              </Row>
              <Row title="Khoảng cách dòng"><Slider label="Khoảng cách dòng" value={draft.lineHeight} min={1.3} max={2.2} step={0.05} onChange={(v) => set({ lineHeight: v })} fmt={(v) => v.toFixed(2)} /></Row>
              <Row title="Khoảng cách đoạn"><Slider label="Khoảng cách đoạn" value={draft.paraSpacing} min={0.3} max={1.8} step={0.05} onChange={(v) => set({ paraSpacing: v })} fmt={(v) => `${v.toFixed(2)} em`} /></Row>
            </div>
          )}

          {section === "reading" && (
            <div>
              <Row title="Độ rộng dòng chữ" desc="Dòng 60–75 ký tự là dễ đọc nhất."><Slider label="Độ rộng" value={draft.readingWidthPx} min={520} max={1000} step={20} onChange={(v) => set({ readingWidthPx: v })} fmt={(v) => `${v}px`} /></Row>
              <Row title="Lề trang"><Slider label="Lề trang" value={draft.readingMargin} min={12} max={80} step={2} onChange={(v) => set({ readingMargin: v })} fmt={(v) => `${v}px`} /></Row>
              <Row title="Căn chữ"><Seg value={draft.textAlign} onChange={(v) => set({ textAlign: v })} options={[{ value: "left", label: "Trái" }, { value: "justify", label: "Đều hai bên" }]} /></Row>
              <Row title="Nền khi đọc" desc="Dùng cho chế độ đọc chữ của tài liệu." stack>
                <div className="row wrap" style={{ gap: 8 }}>
                  {READING_BGS.map((b) => (
                    <button key={b.id} className={`bg-chip ${draft.readingBg === b.id ? "on" : ""}`} onClick={() => set({ readingBg: b.id })}>
                      <span style={{ background: b.color ?? colorOf("bg") }} />{b.name}
                    </button>
                  ))}
                </div>
              </Row>
              <Row title="Tự vào chế độ tập trung" desc="Ẩn menu khi mở tài liệu để đọc không bị phân tâm.">
                <Toggle on={draft.autoFocusReader} onChange={(v) => set({ autoFocusReader: v })} label="Tự vào chế độ tập trung" />
              </Row>
            </div>
          )}
        </div>

        <div className="studio-preview-wrap">
          <div className="tiny muted" style={{ margin: "0 0 6px 4px", letterSpacing: ".12em", textTransform: "uppercase", fontWeight: 600 }}>Xem trước trực tiếp</div>
          <div ref={previewRef} className="studio-preview" aria-label="Xem trước giao diện">
            <div className="pv-shell">
              <div className="pv-side">
                <div className="pv-brand">MINE<br />NOTE</div>
                <div className="pv-nav on"><Home size={14} /> Trang chủ</div>
                <div className="pv-nav"><FileText size={14} /> Tài liệu</div>
                <div className="pv-nav"><BookOpen size={14} /> Sổ tay</div>
                <div className="pv-nav"><GraduationCap size={14} /> AI Tutor</div>
              </div>
              <div className="pv-main">
                <div className="eyebrow">Thứ Sáu</div>
                <h3 style={{ fontSize: "1.5rem", margin: "2px 0 10px" }}>Chào buổi sáng{settings.name ? `, ${settings.name}` : ""}.</h3>
                <div className="card pad" style={{ marginBottom: 10 }}>
                  <div className="row" style={{ gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                    <button className="btn small primary" tabIndex={-1}>Đọc tiếp</button>
                    <button className="btn small" tabIndex={-1}>Sổ tay</button>
                    <span className="chip on">Đang chọn</span>
                    <span className="badge gold">NPV</span>
                  </div>
                  <div className="progress"><span style={{ width: "62%" }} /></div>
                </div>
                <div className="pv-read">
                  <div className="prose">
                    <h4 style={{ marginTop: 0 }}>Giá trị hiện tại ròng</h4>
                    <p><strong>Net Present Value</strong> là tổng giá trị hiện tại của các dòng tiền trừ đi vốn đầu tư ban đầu. Nếu <mark>NPV &gt; 0</mark> thì dự án tạo ra giá trị.</p>
                    <p className="soft-p">Đoạn thứ hai để thấy khoảng cách đoạn, căn lề và độ rộng dòng khi đọc lâu.</p>
                  </div>
                </div>
                <div className="pv-paper" style={{ background: "var(--paper)" }}>
                  <svg width="100%" height="56" aria-hidden><path d="M12 36c20-14 36 10 56-2s30-16 48 0" fill="none" stroke={settings.penColors[0]} strokeWidth="2.2" strokeLinecap="round" /></svg>
                </div>
              </div>
            </div>
          </div>
          <div className="studio-actions">
            <button className="btn primary" disabled={!dirty} onClick={apply}><Check size={16} /> Áp dụng</button>
            <button className="btn" disabled={!dirty} onClick={cancel}><Undo2 size={16} /> Hủy thay đổi</button>
            <button className="btn ghost" onClick={reset} title="Trả mọi thứ trong Theme Studio về mặc định (cần bấm Áp dụng)"><RotateCcw size={16} /> Mặc định</button>
          </div>
          {dirty && <div className="tiny muted" style={{ marginTop: 6, textAlign: "center" }}>Có thay đổi chưa áp dụng.</div>}
          {flash && <div className="notice gold small" style={{ marginTop: 8 }}>{flash}</div>}
        </div>
      </div>
    </div>
  );
}
