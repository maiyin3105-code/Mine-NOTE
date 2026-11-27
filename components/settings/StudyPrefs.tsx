"use client";
import { useEffect, useState } from "react";
import { KeyRound, CheckCircle2, XCircle } from "lucide-react";
import { useSettings } from "@/lib/settings";
import { aiStatus } from "@/lib/ai";
import { Seg } from "@/components/ui";
import { Row } from "./Row";

export default function StudyPrefs() {
  const { settings: s, update } = useSettings();
  const [ai, setAi] = useState<{ configured: boolean; model: string } | null>(null);
  useEffect(() => { aiStatus(true).then(setAi); }, []);
  return (
    <div className="col" style={{ gap: "var(--gap)" }}>
      <section className="card pad-l">
        <h2 style={{ marginBottom: 6 }}>Cá nhân</h2>
        <Row title="Tên hiển thị" desc="Dùng trong lời chào ở Trang chủ."><input className="input" style={{ width: 240 }} value={s.name} onChange={(e) => update({ name: e.target.value })} placeholder="Tên của bạn" /></Row>
        <Row title="Mục tiêu học mỗi ngày" desc="Nhẹ nhàng thôi — đây là gợi ý, không phải áp lực.">
          <select className="select" style={{ width: 160 }} value={s.dailyGoalMinutes} onChange={(e) => update({ dailyGoalMinutes: Number(e.target.value) })}>
            {[15, 30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m} phút</option>)}
          </select>
        </Row>
      </section>

      <section id="ai" className="card pad-l" >
        <h2 style={{ marginBottom: 6 }}>AI Tutor (tùy chọn, có phí theo lượng dùng)</h2>
        <p className="small soft" style={{ marginTop: 0 }}>Mọi tính năng khác của MINE NOTE đều miễn phí và chạy không cần AI. Chỉ AI Tutor, tóm tắt và tạo quiz bằng AI cần khóa API trả phí của Anthropic.</p>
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

    </div>
  );
}
