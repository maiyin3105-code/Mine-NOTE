"use client";
import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, Upload, HardDrive, KeyRound, Trash2, ImagePlus, RotateCcw, Sparkles, CheckCircle2, XCircle } from "lucide-react";
import { useSettings } from "@/lib/settings";
import { db } from "@/lib/db";
import { exportBackup, importBackup, clearAll } from "@/lib/backup";
import { COMPANIONS, EVENT_LABEL, cheer, pickMessage, type CompanionEvent } from "@/lib/companions";
import { useCompanionImages } from "@/lib/useCompanionImages";
import { aiStatus } from "@/lib/ai";
import { Seg, Toggle, fmtSize, timeAgo } from "@/components/ui";

function Row({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="row wrap" style={{ padding: "14px 0", borderTop: "1px solid var(--line)", gap: 16 }}>
      <div className="grow" style={{ minWidth: 220 }}><div style={{ fontWeight: 500 }}>{title}</div>{desc && <div className="small muted">{desc}</div>}</div>
      <div className="row wrap">{children}</div>
    </div>
  );
}

export default function SettingsPage() {
  const { settings: s, update } = useSettings();
  const imgs = useCompanionImages();
  const [usage, setUsage] = useState<{ used: number; quota: number; persisted: boolean } | null>(null);
  const [ai, setAi] = useState<{ configured: boolean; model: string } | null>(null);
  const [bmsg, setBmsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<CompanionEvent>("correct");
  const restoreRef = useRef<HTMLInputElement>(null);
  const lastBackup = useLiveQuery(() => db.kv.get("last-backup"), []);
  const counts = useLiveQuery(async () => ({ docs: await db.documents.count(), books: await db.notebooks.count(), cards: await db.cards.count() }), []);

  useEffect(() => {
    (async () => {
      const est = await navigator.storage?.estimate?.();
      const persisted = (await navigator.storage?.persisted?.()) ?? false;
      setUsage({ used: est?.usage ?? 0, quota: est?.quota ?? 0, persisted });
    })();
    aiStatus(true).then(setAi);
    if (location.hash) setTimeout(() => document.querySelector(location.hash)?.scrollIntoView({ behavior: "smooth" }), 200);
  }, []);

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

  return (
    <div className="content" style={{ maxWidth: 900 }}>
      <div className="page-head">
        <div className="grow"><div className="eyebrow">Settings</div><h1>Cài đặt</h1></div>
      </div>

      <section className="card pad-l" style={{ marginBottom: 18 }}>
        <h2 style={{ marginBottom: 6 }}>Cá nhân</h2>
        <Row title="Tên hiển thị" desc="Dùng trong lời chào ở Trang chủ."><input className="input" style={{ width: 240 }} value={s.name} onChange={(e) => update({ name: e.target.value })} placeholder="Tên của bạn" /></Row>
        <Row title="Mục tiêu học mỗi ngày" desc="Nhẹ nhàng thôi — đây là gợi ý, không phải áp lực.">
          <select className="select" style={{ width: 160 }} value={s.dailyGoalMinutes} onChange={(e) => update({ dailyGoalMinutes: Number(e.target.value) })}>
            {[15, 30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m} phút</option>)}
          </select>
        </Row>
      </section>

      <section className="card pad-l" style={{ marginBottom: 18 }}>
        <h2 style={{ marginBottom: 6 }}>Hiển thị & đọc</h2>
        <Row title="Giao diện"><Seg value={s.theme} onChange={(v) => update({ theme: v })} options={[{ value: "ivory", label: "Ivory" }, { value: "sepia", label: "Sepia" }, { value: "night", label: "Ban đêm" }]} /></Row>
        <Row title="Cỡ giao diện" desc="Phóng to/thu nhỏ toàn bộ nút và chữ.">
          <Seg value={String(s.uiScale)} onChange={(v) => update({ uiScale: Number(v) })} options={[{ value: "0.92", label: "Nhỏ" }, { value: "1", label: "Vừa" }, { value: "1.08", label: "Lớn" }, { value: "1.16", label: "Rất lớn" }]} />
        </Row>
        <Row title="Cỡ chữ khi đọc" desc="Áp dụng cho chế độ đọc và câu trả lời của AI.">
          <button className="btn icon small" onClick={() => update({ readingFont: Math.max(15, s.readingFont - 1) })}>A−</button>
          <span style={{ width: 44, textAlign: "center" }}>{s.readingFont}px</span>
          <button className="btn icon small" onClick={() => update({ readingFont: Math.min(26, s.readingFont + 1) })}>A+</button>
        </Row>
        <Row title="Độ rộng dòng chữ"><Seg value={s.readingWidth} onChange={(v) => update({ readingWidth: v })} options={[{ value: "narrow", label: "Hẹp" }, { value: "medium", label: "Vừa" }, { value: "wide", label: "Rộng" }]} /></Row>
        <div className="prose" style={{ marginTop: 10, padding: 16, background: "var(--surface-2)", borderRadius: 10 }}>
          <p><mark>Net Present Value</mark> (NPV — giá trị hiện tại ròng) là tổng giá trị hiện tại của các dòng tiền tương lai trừ đi vốn đầu tư ban đầu. Đây là đoạn xem trước cỡ chữ.</p>
        </div>
      </section>

      <section className="card pad-l" style={{ marginBottom: 18 }}>
        <h2 style={{ marginBottom: 6 }}>Viết tay & Apple Pencil</h2>
        <Row title="Chỉ dùng bút để viết" desc="Bật: Apple Pencil viết, ngón tay cuộn trang (chống chạm nhầm lòng bàn tay). Tắt: ngón tay cũng vẽ được.">
          <Toggle on={s.penOnly} onChange={(v) => update({ penOnly: v })} label="Chỉ dùng bút" />
        </Row>
        <p className="tiny muted" style={{ marginBottom: 0 }}>Trình duyệt Safari hỗ trợ áp lực bút Apple Pencil (nét đậm nhạt). Một số tính năng gốc của iPadOS như Scribble (chuyển chữ viết tay thành chữ gõ) và nhấn đúp bút để đổi công cụ không có trong ứng dụng web. Mẹo: “Thêm vào Màn hình chính” trong Safari để dùng toàn màn hình như ứng dụng thật.</p>
      </section>

      <section id="ai" className="card pad-l" style={{ marginBottom: 18 }}>
        <h2 style={{ marginBottom: 6 }}>AI Tutor</h2>
        <Row title="Trạng thái">
          {ai === null ? <span className="spinner" /> : ai.configured
            ? <span className="badge green"><CheckCircle2 size={12} /> Đã bật · {ai.model}</span>
            : <span className="badge red"><XCircle size={12} /> Chưa cấu hình</span>}
        </Row>
        <Row title="Ngôn ngữ giải thích mặc định">
          <select className="select" style={{ width: 260 }} value={s.aiLanguage} onChange={(e) => update({ aiLanguage: e.target.value as typeof s.aiLanguage })}>
            <option value="vi">Tiếng Việt (giữ thuật ngữ tiếng Anh)</option><option value="bilingual">Song ngữ Việt – Anh</option><option value="en">English</option>
          </select>
        </Row>
        <Row title="Mức giải thích mặc định"><Seg value={s.aiLevel} onChange={(v) => update({ aiLevel: v })} options={[{ value: "simple", label: "Đơn giản" }, { value: "standard", label: "Chuẩn" }, { value: "advanced", label: "Nâng cao" }]} /></Row>
        <details style={{ marginTop: 10 }} open={ai?.configured === false}>
          <summary style={{ cursor: "pointer", fontWeight: 600, padding: "8px 0" }}><KeyRound size={16} style={{ verticalAlign: -3 }} /> Cách bật AI (khoảng 10 phút)</summary>
          <div className="prose" style={{ fontSize: 16 }}>
            <ol>
              <li>Vào <a href="https://console.anthropic.com" target="_blank" rel="noreferrer">console.anthropic.com</a>, tạo tài khoản, vào <b>Billing</b> nạp tín dụng (ví dụ 5 USD) và đặt <b>giới hạn chi tiêu hằng tháng</b> để không bao giờ bị tính quá.</li>
              <li>Vào <b>API Keys</b> → <b>Create Key</b> → sao chép khóa (bắt đầu bằng <code>sk-ant-</code>). Không gửi khóa này cho ai.</li>
              <li>Trên <a href="https://vercel.com" target="_blank" rel="noreferrer">vercel.com</a>, mở dự án → <b>Settings → Environment Variables</b> → thêm <code>ANTHROPIC_API_KEY</code> = khóa vừa tạo.</li>
              <li>(Tùy chọn) thêm <code>AI_MODEL</code> để chọn mô hình. Mặc định <code>claude-opus-5-5</code> (chất lượng cao nhất).</li>
              <li>Vào tab <b>Deployments</b> → bấm ⋯ ở bản mới nhất → <b>Redeploy</b>. Xong!</li>
            </ol>
            <p><b>Chi phí ước tính</b> (trả theo lượng dùng, không phải phí cố định):</p>
            <table>
              <thead><tr><th>Việc</th><th>Opus 5.5 (mặc định)</th><th>Sonnet 5.5</th><th>Haiku 5.5</th></tr></thead>
              <tbody>
                <tr><td>Một câu hỏi AI Tutor</td><td>~1.500–2.500đ</td><td>~800–1.200đ</td><td>~50đ</td></tr>
                <tr><td>Tóm tắt một chương 30 trang</td><td>~5.000đ</td><td>~2.500đ</td><td>~150đ</td></tr>
                <tr><td>Tạo quiz 10 câu</td><td>~4.000đ</td><td>~2.000đ</td><td>~100đ</td></tr>
              </tbody>
            </table>
            <p className="small">Giá tham khảo: Opus 5.5 khoảng 4 USD / 1 triệu token đầu vào và 20 USD / 1 triệu token đầu ra; Sonnet 5.5 bằng một nửa; Haiku 5.5 rẻ hơn khoảng 40 lần. Con số thực tế phụ thuộc độ dài tài liệu bạn chọn. Xem mức dùng thật tại console.anthropic.com → Usage.</p>
            <p className="small">Khóa API chỉ nằm trên máy chủ Vercel. Ứng dụng trên iPad không bao giờ thấy hay lưu khóa. Nội dung đoạn tài liệu liên quan sẽ được gửi tới Anthropic khi bạn dùng tính năng AI.</p>
          </div>
        </details>
      </section>

      <section id="companions" className="card pad-l" style={{ marginBottom: 18 }}>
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
                {(Object.keys(EVENT_LABEL) as CompanionEvent[]).map((e) => <button key={e} className={`chip ${preview === e ? "on" : ""}`} onClick={() => setPreview(e)}>{EVENT_LABEL[e]}</button>)}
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

      <section id="backup" className="card pad-l" style={{ marginBottom: 18 }}>
        <h2 style={{ marginBottom: 6 }}>Dữ liệu & sao lưu</h2>
        <div className="notice" style={{ marginBottom: 10 }}>
          <HardDrive size={20} style={{ flexShrink: 0 }} />
          <div className="small">
            <b>Dữ liệu được lưu cục bộ</b> trong trình duyệt trên thiết bị này (IndexedDB): tài liệu gốc, ghi chú, sổ tay, flashcard, tiến độ. Không có máy chủ nào lưu dữ liệu của bạn.
            Vì vậy, dữ liệu trên iPad và trên máy tính là riêng biệt, và nếu xóa dữ liệu Safari thì sẽ mất. Hãy <b>sao lưu định kỳ</b> (ví dụ lưu vào iCloud Drive / Tệp).
          </div>
        </div>
        <Row title="Dung lượng đã dùng" desc={usage ? `${counts?.docs ?? 0} tài liệu · ${counts?.books ?? 0} sổ tay · ${counts?.cards ?? 0} flashcard` : ""}>
          {usage ? <span className="small">{fmtSize(usage.used)}{usage.quota ? ` / ${fmtSize(usage.quota)}` : ""}</span> : <span className="spinner" />}
        </Row>
        <Row title="Lưu trữ bền vững" desc="Yêu cầu trình duyệt không tự xóa dữ liệu khi thiếu bộ nhớ. Thêm ứng dụng vào Màn hình chính giúp Safari giữ dữ liệu tốt hơn.">
          {usage?.persisted ? <span className="badge green">Đã bật</span> : <button className="btn small" onClick={async () => { const ok = await navigator.storage?.persist?.(); setUsage((u) => u && { ...u, persisted: !!ok }); }}>Yêu cầu</button>}
        </Row>
        <Row title="Sao lưu toàn bộ" desc={`Tải về một tệp .json chứa mọi thứ, kể cả tệp gốc. Lần gần nhất: ${lastBackup?.value ? timeAgo(lastBackup.value as number) : "chưa có"}.`}>
          <button className="btn primary" onClick={() => exportBackup(setBmsg).catch((e) => setBmsg(`Lỗi: ${e.message}`))}><Download size={16} /> Tạo bản sao lưu</button>
        </Row>
        <Row title="Khôi phục từ bản sao lưu" desc="Thay thế toàn bộ dữ liệu hiện tại bằng dữ liệu trong tệp.">
          <button className="btn" onClick={() => restoreRef.current?.click()}><Upload size={16} /> Chọn tệp…</button>
          <input ref={restoreRef} type="file" accept="application/json,.json" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && confirm("Khôi phục sẽ THAY THẾ toàn bộ dữ liệu hiện có. Tiếp tục?")) importBackup(f, setBmsg).catch((err) => setBmsg(`Lỗi: ${err.message}`));
            e.target.value = "";
          }} />
        </Row>
        <Row title="Xóa toàn bộ dữ liệu" desc="Không thể hoàn tác. Hãy sao lưu trước.">
          <button className="btn danger" onClick={async () => { if (confirm("Xóa TẤT CẢ tài liệu, sổ tay, ghi chú và tiến độ trên thiết bị này?") && confirm("Chắc chắn chứ? Không thể hoàn tác.")) { await clearAll(); location.href = "/"; } }}><Trash2 size={16} /> Xóa tất cả</button>
        </Row>
        {bmsg && <div className="notice gold small" style={{ marginTop: 10 }}>{bmsg}</div>}
      </section>
      <p className="tiny muted" style={{ textAlign: "center" }}>The Knowledge Desk · A little space to learn big things.</p>
    </div>
  );
}
