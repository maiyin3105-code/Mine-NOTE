"use client";
import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, Upload, HardDrive, Trash2, Share2, ShieldCheck, Smartphone, WifiOff, RefreshCw, CheckCircle2, AlertTriangle } from "lucide-react";
import { useSettings } from "@/lib/settings";
import { db } from "@/lib/db";
import { buildBackup, downloadBackup, shareBackup, readBackup, restoreBackup, clearAll, type BackupPreview } from "@/lib/backup";
import { warm } from "@/components/PwaManager";
import { Modal, fmtSize, timeAgo } from "@/components/ui";
import { Row } from "./Row";

export default function DataPrefs() {
  const { settings: s, update } = useSettings();
  const [usage, setUsage] = useState<{ used: number; quota: number; persisted: boolean } | null>(null);
  const [bmsg, setBmsg] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [restoreErr, setRestoreErr] = useState<string | null>(null);
  const [app, setApp] = useState<{ standalone: boolean; sw: boolean; version: string | null; cachedPages: number } | null>(null);
  const restoreRef = useRef<HTMLInputElement>(null);
  const lastBackup = useLiveQuery(() => db.kv.get("last-backup"), []);
  const counts = useLiveQuery(async () => ({ docs: await db.documents.count(), books: await db.notebooks.count(), pages: await db.pages.count(), cards: await db.cards.count() }), []);

  const refreshApp = async () => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    let version: string | null = null;
    let cachedPages = 0;
    const ctrl = navigator.serviceWorker?.controller;
    if (ctrl) {
      version = await new Promise<string | null>((res) => {
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => res(e.data);
        ctrl.postMessage({ type: "VERSION" }, [ch.port2]);
        setTimeout(() => res(null), 1500);
      });
    }
    if ("caches" in window) {
      for (const n of await caches.keys()) if (n === "mn-pages" || n.startsWith("mn-shell")) cachedPages += (await (await caches.open(n)).keys()).filter((r) => !/\.\w+$/.test(new URL(r.url).pathname)).length;
    }
    setApp({ standalone, sw: !!ctrl, version, cachedPages });
  };

  useEffect(() => {
    (async () => {
      const est = await navigator.storage?.estimate?.();
      const persisted = (await navigator.storage?.persisted?.()) ?? false;
      setUsage({ used: est?.usage ?? 0, quota: est?.quota ?? 0, persisted });
    })();
    refreshApp();
  }, []);

  const make = async () => {
    setBusy(true);
    try { setFile(await buildBackup(setBmsg)); } catch (e) { setBmsg(`Lỗi: ${(e as Error).message}`); }
    setBusy(false);
  };
  const daysSince = lastBackup?.value ? Math.floor((Date.now() - (lastBackup.value as number)) / 86400000) : null;

  return (
    <div className="col" style={{ gap: "var(--gap)" }}>
      <section className="card pad-l">
        <h2 style={{ marginBottom: 6 }}>Dữ liệu của bạn nằm ở đâu?</h2>
        <div className="notice" style={{ marginBottom: 6 }}>
          <HardDrive size={20} style={{ flexShrink: 0 }} />
          <div className="small">
            Mọi thứ (tài liệu gốc, nét bút, ghi chú, sổ tay, flashcard, tiến độ và cài đặt giao diện) được lưu <b>ngay trên thiết bị này</b>, trong bộ nhớ của trình duyệt (IndexedDB).
            Không có máy chủ hay dịch vụ đám mây nào lưu dữ liệu của bạn, nên không tốn phí và không ai khác xem được.
            <br />Điều này cũng có nghĩa: dữ liệu trên iPad và trên máy tính là <b>riêng biệt</b>, và nếu xóa dữ liệu trang web trong Safari hoặc xóa ứng dụng khỏi Màn hình chính thì dữ liệu sẽ mất. Bộ nhớ trình duyệt <b>không phải vĩnh viễn</b>, nên hãy sao lưu định kỳ.
          </div>
        </div>
        <Row title="Dung lượng đã dùng" desc={counts ? `${counts.docs} tài liệu · ${counts.books} sổ tay (${counts.pages} trang) · ${counts.cards} flashcard` : ""}>
          {usage ? <span className="small">{fmtSize(usage.used)}{usage.quota ? ` / khoảng ${fmtSize(usage.quota)} cho phép` : ""}</span> : <span className="spinner" />}
        </Row>
        <Row title="Lưu trữ bền vững" desc="Xin trình duyệt không tự xóa dữ liệu khi máy thiếu bộ nhớ. Thêm ứng dụng vào Màn hình chính giúp Safari giữ dữ liệu tốt hơn.">
          {usage?.persisted ? <span className="badge green"><ShieldCheck size={12} /> Đã bật</span> : <button className="btn small" onClick={async () => { const ok = await navigator.storage?.persist?.(); setUsage((u) => u && { ...u, persisted: !!ok }); if (!ok) setBmsg("Trình duyệt chưa cho phép. Hãy thêm MINE NOTE vào Màn hình chính rồi thử lại."); }}>Yêu cầu</button>}
        </Row>
      </section>

      <section id="backup" className="card pad-l">
        <h2 style={{ marginBottom: 6 }}>Sao lưu</h2>
        <Row title="Lần sao lưu gần nhất" desc={daysSince === null ? "Chưa sao lưu lần nào." : daysSince === 0 ? "Hôm nay." : `${timeAgo(lastBackup!.value as number)}.`}>
          {daysSince === null || daysSince > 7 ? <span className="badge red"><AlertTriangle size={12} /> Nên sao lưu</span> : <span className="badge green"><CheckCircle2 size={12} /> Ổn</span>}
        </Row>
        <Row title="Nhắc tôi sao lưu" desc="Hiện lời nhắc nhẹ ở Trang chủ khi đã lâu chưa sao lưu.">
          <select className="select" style={{ width: 170 }} value={s.backupReminderDays} onChange={(e) => update({ backupReminderDays: Number(e.target.value) })}>
            <option value={0}>Không nhắc</option><option value={3}>Sau 3 ngày</option><option value={7}>Sau 7 ngày</option><option value={14}>Sau 14 ngày</option><option value={30}>Sau 30 ngày</option>
          </select>
        </Row>
        <Row title="Tạo bản sao lưu" desc="Gói mọi thứ, kể cả tệp gốc và nét bút, thành một tệp .json.">
          <button className="btn primary" disabled={busy} onClick={make}>{busy ? <span className="spinner" /> : <Download size={16} />} Tạo bản sao lưu</button>
        </Row>
        {file && (
          <div className="notice gold" style={{ marginTop: 6 }}>
            <CheckCircle2 size={20} style={{ flexShrink: 0 }} />
            <div className="grow small"><b>{file.name}</b> ({(file.size / 1024 / 1024).toFixed(1)} MB) đã sẵn sàng. Lưu nó vào Tệp / iCloud Drive:</div>
            <div className="row wrap" style={{ gap: 6 }}>
              <button className="btn small primary" onClick={async () => { if (!(await shareBackup(file))) { await downloadBackup(file); } setBmsg("Đã lưu bản sao lưu. Hãy kiểm tra trong ứng dụng Tệp."); }}><Share2 size={15} /> Lưu / Chia sẻ</button>
              <button className="btn small" onClick={async () => { await downloadBackup(file); setBmsg("Đã tải xuống. Trên iPad: mở thanh tải xuống (biểu tượng ↓) → tệp → Chia sẻ → Lưu vào Tệp."); }}><Download size={15} /> Tải xuống</button>
            </div>
          </div>
        )}
        {bmsg && <div className="notice small" style={{ marginTop: 10 }}>{bmsg}</div>}
        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: "pointer", fontWeight: 600, padding: "8px 0" }}>Hướng dẫn sao lưu và khôi phục trên iPad</summary>
          <div className="prose" style={{ fontSize: 16 }}>
            <p><b>Sao lưu</b></p>
            <ol>
              <li>Bấm <b>Tạo bản sao lưu</b>, đợi vài giây.</li>
              <li>Bấm <b>Lưu / Chia sẻ</b> → chọn <b>Lưu vào Tệp</b> → chọn <b>iCloud Drive</b> (hoặc “Trên iPad của tôi”) → <b>Lưu</b>.</li>
              <li>Làm việc này mỗi tuần, hoặc trước khi cập nhật iPadOS, xóa dữ liệu Safari, hay đổi máy.</li>
            </ol>
            <p><b>Khôi phục</b> (ví dụ sang iPad mới, hoặc sau khi lỡ xóa)</p>
            <ol>
              <li>Mở MINE NOTE → <b>Cài đặt → Dữ liệu</b> → <b>Chọn tệp sao lưu…</b></li>
              <li>Chọn tệp <code>mine-note-backup-….json</code> trong ứng dụng Tệp.</li>
              <li>Xem lại số tài liệu, sổ tay trong tệp rồi bấm <b>Khôi phục</b>. Dữ liệu hiện tại trên máy sẽ được thay bằng dữ liệu trong tệp.</li>
            </ol>
            <p className="small">Tệp sao lưu chứa toàn bộ nội dung của bạn, hãy giữ nó ở nơi riêng tư.</p>
          </div>
        </details>
      </section>

      <section className="card pad-l">
        <h2 style={{ marginBottom: 6 }}>Khôi phục</h2>
        <Row title="Khôi phục từ bản sao lưu" desc="Bạn sẽ được xem trước nội dung tệp trước khi bất cứ thứ gì thay đổi.">
          <button className="btn" onClick={() => restoreRef.current?.click()}><Upload size={16} /> Chọn tệp sao lưu…</button>
          <input ref={restoreRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setRestoreErr(null);
            try { setPreview(await readBackup(f)); } catch (err) { setRestoreErr((err as Error).message); }
          }} />
        </Row>
        {restoreErr && <div className="notice small" style={{ marginTop: 6, borderLeftColor: "#a35d44" }}><AlertTriangle size={18} /> {restoreErr} Dữ liệu hiện tại không bị thay đổi.</div>}
        <Row title="Xóa toàn bộ dữ liệu" desc="Không thể hoàn tác. Hãy sao lưu trước.">
          <button className="btn danger" onClick={async () => { if (confirm("Xóa TẤT CẢ tài liệu, sổ tay, ghi chú và tiến độ trên thiết bị này?") && confirm("Chắc chắn chứ? Không thể hoàn tác.")) { await clearAll(); location.href = "/"; } }}><Trash2 size={16} /> Xóa tất cả</button>
        </Row>
      </section>

      <section className="card pad-l">
        <h2 style={{ marginBottom: 6 }}>Ứng dụng & dùng offline</h2>
        <Row title="Cài như ứng dụng" desc={app?.standalone ? "MINE NOTE đang chạy như một ứng dụng riêng." : "Trong Safari: bấm nút Chia sẻ (ô vuông có mũi tên) → Thêm vào MH chính → Thêm. Sau đó mở MINE NOTE từ Màn hình chính."}>
          {app?.standalone ? <span className="badge green"><Smartphone size={12} /> Đã cài</span> : <span className="badge gold"><Smartphone size={12} /> Đang mở trong trình duyệt</span>}
        </Row>
        <Row title="Sẵn sàng offline" desc={app?.sw ? `Đã lưu ${app.cachedPages} trang để mở khi không có mạng. Tài liệu, sổ tay, luyện tập dùng được offline; AI cần mạng.` : "Bộ nhớ offline sẽ được chuẩn bị sau lần mở đầu tiên có mạng."}>
          {app?.sw ? <span className="badge green"><WifiOff size={12} /> Đã bật{app.version ? ` · bản ${app.version}` : ""}</span> : <span className="badge">Chưa bật</span>}
          <button className="btn small" onClick={async () => { await warm(); setTimeout(refreshApp, 4000); setBmsg("Đang chuẩn bị các tài liệu và sổ tay để dùng offline…"); }}><RefreshCw size={14} /> Chuẩn bị lại</button>
        </Row>
        <Row title="Kiểm tra bản cập nhật" desc="Ứng dụng tự kiểm tra mỗi khi bạn mở lại. Khi có bản mới, một thông báo nhỏ sẽ hiện ra để bạn chọn lúc cập nhật.">
          <button className="btn small" onClick={async () => { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); setBmsg(r ? "Đã kiểm tra. Nếu có bản mới, thông báo cập nhật sẽ hiện ở cuối màn hình." : "Chưa bật chế độ ứng dụng (chỉ có trên bản đã deploy)."); }}><RefreshCw size={14} /> Kiểm tra</button>
        </Row>
      </section>

      <RestoreModal preview={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

function RestoreModal({ preview, onClose }: { preview: BackupPreview | null; onClose: () => void }) {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [safe, setSafe] = useState<File | null>(null);
  if (!preview) return null;
  const c = preview.counts;
  return (
    <Modal open onClose={() => { if (!busy) { setSafe(null); setStatus(null); onClose(); } }} title="Khôi phục bản sao lưu"
      actions={<>
        <button className="btn" disabled={busy} onClick={onClose}>Hủy</button>
        <button className="btn primary" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await restoreBackup(preview, setStatus); } catch (e) { setStatus(`Không khôi phục được: ${(e as Error).message}. Dữ liệu hiện tại vẫn còn nguyên.`); setBusy(false); }
        }}>{busy ? <span className="spinner" /> : <Upload size={16} />} Khôi phục</button>
      </>}>
      <p style={{ marginTop: 0 }}>Tệp này được tạo {preview.exportedAt ? new Date(preview.exportedAt).toLocaleString("vi-VN") : "(không rõ ngày)"} và chứa:</p>
      <ul className="small" style={{ marginTop: 0 }}>
        <li>{c.documents} tài liệu, {c.annotations} trang có ghi chú/nét bút</li>
        <li>{c.notebooks} sổ tay, {c.pages} trang sổ tay</li>
        <li>{c.cards} flashcard, {c.resources} tài liệu học do AI tạo</li>
        <li>Cài đặt giao diện và bạn đồng hành</li>
      </ul>
      <div className="notice gold small">
        <AlertTriangle size={18} style={{ flexShrink: 0 }} />
        <div className="grow">Khôi phục sẽ <b>thay thế toàn bộ</b> dữ liệu hiện có trên máy này. Nếu muốn giữ dữ liệu hiện tại, hãy lưu nó trước.</div>
      </div>
      <div className="row wrap" style={{ marginTop: 10, gap: 8 }}>
        {!safe ? (
          <button className="btn small" disabled={busy} onClick={async () => { setBusy(true); setSafe(await buildBackup(setStatus)); setBusy(false); }}><Download size={15} /> Sao lưu dữ liệu hiện tại trước</button>
        ) : (
          <button className="btn small primary" onClick={async () => { if (!(await shareBackup(safe))) await downloadBackup(safe); setStatus("Đã lưu bản sao lưu dữ liệu hiện tại."); }}><Share2 size={15} /> Lưu bản sao lưu hiện tại</button>
        )}
      </div>
      {status && <p className="small soft">{status}</p>}
    </Modal>
  );
}
