"use client";
import { useState } from "react";
import { ImagePlus, RotateCcw, Sparkles, Volume2, Plus, Trash2 } from "lucide-react";
import { useSettings } from "@/lib/settings";
import { db } from "@/lib/db";
import { COMPANIONS, EVENT_LABEL, cheer, pickMessage, type CompanionEvent } from "@/lib/companions";
import { useCompanionImages } from "@/lib/useCompanionImages";
import { playSound } from "@/lib/sound";
import { Seg, Toggle } from "@/components/ui";
import { Row, Slider } from "./Row";

export default function ExperiencePrefs() {
  const { settings: s, update } = useSettings();
  const imgs = useCompanionImages();
  const [preview, setPreview] = useState<CompanionEvent>("correct");
  const [msg, setMsg] = useState("");

  const uploadImg = async (id: string, f: File) => {
    // downscale to keep storage small
    const bmp = await createImageBitmap(f);
    const size = 480;
    const sc = Math.max(size / bmp.width, size / bmp.height);
    const c = document.createElement("canvas");
    c.width = size; c.height = size;
    c.getContext("2d")!.drawImage(bmp, (size - bmp.width * sc) / 2, (size - bmp.height * sc) / 2, bmp.width * sc, bmp.height * sc);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.88));
    await db.kv.put({ key: `companion-img:${id}`, value: blob });
  };
  const events = Object.keys(EVENT_LABEL) as CompanionEvent[];

  return (
    <div className="col" style={{ gap: "var(--gap)" }}>
      <section className="card pad-l">
        <h2 style={{ marginBottom: 4 }}>Chuyển động & âm thanh</h2>
        <Row title="Hiệu ứng chuyển động" desc="Tắt để giao diện đứng yên hoàn toàn (hữu ích khi tiết kiệm pin hoặc dễ chóng mặt).">
          <Toggle on={s.animations} onChange={(v) => update({ animations: v })} label="Hiệu ứng chuyển động" />
        </Row>
        <Row title="Âm thanh nhỏ" desc="Tiếng chuông nhẹ khi trả lời đúng/sai, xong bài, đạt mục tiêu. Tắt theo mặc định.">
          <Toggle on={s.sounds} onChange={(v) => { update({ sounds: v }); if (v) playSound("correct", s.soundVolume); }} label="Âm thanh" />
        </Row>
        {s.sounds && (
          <Row title="Âm lượng">
            <Slider label="Âm lượng" value={s.soundVolume} min={0.1} max={1} step={0.1} onChange={(v) => update({ soundVolume: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
            <div className="row wrap" style={{ gap: 6 }}>
              {(["correct", "incorrect", "goal"] as const).map((e) => <button key={e} className="btn small" onClick={() => playSound(e, s.soundVolume)}><Volume2 size={14} /> {EVENT_LABEL[e]}</button>)}
            </div>
          </Row>
        )}
        <p className="tiny muted" style={{ marginBottom: 0 }}>Âm thanh được tạo ngay trên máy (không tải tệp nào). Nếu iPad đang bật chế độ im lặng, có thể sẽ không nghe thấy.</p>
      </section>

      <section className="card pad-l">
        <h2 style={{ marginBottom: 4 }}>Lời động viên</h2>
        <p className="small soft" style={{ marginTop: 0 }}>Chọn khi nào muốn được động viên, và thêm câu của riêng bạn. Câu của bạn sẽ được xen kẽ với lời của bạn đồng hành.</p>
        <div className="field-title">Hiện lời nhắn khi</div>
        <div className="row wrap" style={{ gap: 6 }}>
          {events.map((e) => (
            <button key={e} className={`chip ${s.companionEvents[e] ? "on" : ""}`} aria-pressed={s.companionEvents[e]} onClick={() => update({ companionEvents: { ...s.companionEvents, [e]: !s.companionEvents[e] } })}>{EVENT_LABEL[e]}</button>
          ))}
        </div>
        <div className="field-title">Câu động viên của riêng bạn</div>
        {s.customMessages.map((m, i) => (
          <div key={i} className="row" style={{ marginBottom: 6 }}>
            <span className="grow small" style={{ fontFamily: "var(--font-read)" }}>“{m}”</span>
            <button className="btn icon small ghost" onClick={() => update({ customMessages: s.customMessages.filter((_, k) => k !== i) })} aria-label="Xóa"><Trash2 size={15} /></button>
          </div>
        ))}
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (msg.trim()) { update({ customMessages: [...s.customMessages, msg.trim()].slice(0, 30) }); setMsg(""); } }}>
          <input className="input grow" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="VD: Từng chút một, mình sẽ giỏi tài chính!" maxLength={140} />
          <button className="btn" type="submit"><Plus size={16} /> Thêm</button>
        </form>
      </section>

      <section id="companions" className="card pad-l">
        <h2 style={{ marginBottom: 6 }}>Bạn đồng hành học tập</h2>
        <p className="small muted" style={{ marginTop: 0 }}>Lời động viên nhỏ khi bạn trả lời đúng, sai, xong bài hoặc đạt mục tiêu. Hình minh họa là tranh gốc đơn giản, không phải ảnh thật. Bạn có thể tải ảnh của riêng mình cho từng ô. Tính năng này lấy cảm hứng từ sở thích cá nhân và không liên kết hay được bảo trợ bởi IVE hoặc Starship Entertainment.</p>
        <Row title="Bật bạn đồng hành"><Toggle on={s.companionsEnabled} onChange={(v) => update({ companionsEnabled: v })} label="Bật bạn đồng hành" /></Row>
        {s.companionsEnabled && (
          <>
            <Row title="Tần suất xuất hiện" desc="Mục tiêu ngày, cột mốc và hoàn thành bài luôn được chúc mừng.">
              <select className="select" style={{ width: 180 }} value={s.companionFrequency} onChange={(e) => update({ companionFrequency: e.target.value as typeof s.companionFrequency })}>
                <option value="always">Mọi lúc</option><option value="often">Thường xuyên</option><option value="sometimes">Thỉnh thoảng</option><option value="rarely">Hiếm khi</option>
              </select>
            </Row>
            <Row title="Ngôn ngữ lời nhắn">
              <Seg value={s.companionLanguage} onChange={(v) => update({ companionLanguage: v })} options={[{ value: "vi", label: "Tiếng Việt" }, { value: "en", label: "English" }, { value: "ko-mix", label: "Việt + 화이팅" }]} />
            </Row>
            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14 }}>
              <div className="row between" style={{ marginBottom: 10 }}>
                <b>Chọn bạn đồng hành</b>
                <button className={`chip ${s.companionId === "random" ? "on" : ""}`} onClick={() => update({ companionId: "random" })}>Ngẫu nhiên</button>
              </div>
              <div className="grid g3" style={{ gap: 12 }}>
                {COMPANIONS.map((c) => (
                  <div key={c.id} className={`comp-card ${s.companionId === c.id ? "on" : ""}`} onClick={() => update({ companionId: c.id })}>
                    <div className="pic">{imgs[c.id] && <img src={imgs[c.id]} alt={c.name} />}</div>
                    <b>{c.name}</b>
                    <div className="row" style={{ gap: 4 }} onClick={(e) => e.stopPropagation()}>
                      <label className="btn small ghost" style={{ cursor: "pointer" }}><ImagePlus size={14} /> Ảnh
                        <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadImg(c.id, f); e.target.value = ""; }} />
                      </label>
                      <button className="btn small ghost" onClick={() => db.kv.delete(`companion-img:${c.id}`)} title="Dùng lại hình minh họa gốc"><RotateCcw size={14} /></button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14, marginTop: 16 }}>
              <b>Bộ sưu tập phản ứng</b>
              <div className="row wrap" style={{ gap: 6, margin: "10px 0" }}>
                {events.map((e) => <button key={e} className={`chip ${preview === e ? "on" : ""}`} onClick={() => setPreview(e)}>{EVENT_LABEL[e]}</button>)}
              </div>
              <div className="grid g3" style={{ gap: 10 }}>
                {COMPANIONS.map((c) => (
                  <div key={c.id} className="row" style={{ alignItems: "flex-start", padding: 10, border: "1px solid var(--line)", borderRadius: 12, background: "var(--surface-2)" }}>
                    <div style={{ width: 40, height: 40, borderRadius: 10, overflow: "hidden", flexShrink: 0 }}>{imgs[c.id] && <img src={imgs[c.id]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}</div>
                    <div className="small" style={{ fontFamily: "var(--font-read)" }}><b style={{ color: "var(--mocha)" }}>{c.name}</b><br />{pickMessage(preview, s.companionLanguage)}</div>
                  </div>
                ))}
              </div>
              <button className="btn small" style={{ marginTop: 12 }} onClick={() => cheer(preview)}><Sparkles size={15} /> Thử hiện thông báo</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
