# The Knowledge Desk

*A little space to learn big things.*

Không gian học tập và ghi chép cá nhân, tối ưu cho iPad (Safari, Apple Pencil). Tài liệu, sổ tay, AI Tutor dựa trên nguồn, luyện tập, flashcard lặp lại ngắt quãng, Smart Library và theo dõi tiến độ.

## Chạy trên máy

```bash
npm install
cp .env.example .env.local   # điền ANTHROPIC_API_KEY nếu muốn dùng AI
npm run dev                  # http://localhost:3000
```

`npm run build && npm start` để chạy bản production.

## Deploy lên Vercel

1. Đẩy mã nguồn lên một repository GitHub (riêng tư cũng được).
2. Vào https://vercel.com → **Add New… → Project** → chọn repository → **Deploy** (Vercel tự nhận Next.js, không cần đổi gì).
3. Muốn bật AI: **Settings → Environment Variables** → thêm `ANTHROPIC_API_KEY` (và tùy chọn `AI_MODEL`) → **Deployments → Redeploy**.

Không có khóa API, ứng dụng vẫn chạy đầy đủ, chỉ các tính năng AI hiện thông báo hướng dẫn cài đặt.

## Biến môi trường

| Tên | Bắt buộc | Ý nghĩa |
|---|---|---|
| `ANTHROPIC_API_KEY` | Chỉ cho tính năng AI | Khóa từ https://console.anthropic.com. Chỉ dùng trên máy chủ, không bao giờ gửi xuống trình duyệt. |
| `AI_MODEL` | Không | Mặc định `claude-opus-5-5`. Rẻ hơn: `claude-sonnet-5-5`, `claude-haiku-5-5`. |

## Dữ liệu

Toàn bộ tài liệu, sổ tay, nét bút, kết quả luyện tập lưu trong IndexedDB của trình duyệt trên từng thiết bị. Không có máy chủ lưu dữ liệu. Dùng **Cài đặt → Dữ liệu & sao lưu** để xuất/nhập bản sao lưu JSON (gồm cả file gốc) và chuyển giữa các thiết bị.

Khi hỏi AI, chỉ phần văn bản liên quan của tài liệu được gửi qua máy chủ của ứng dụng tới Anthropic.

## Kỹ thuật

Next.js 15 (App Router), React 19, TypeScript, Dexie (IndexedDB), pdf.js, mammoth (DOCX), JSZip (PPTX), tesseract.js (OCR tiếng Việt + Anh, tự host trong `public/tesseract`), TipTap, Anthropic TypeScript SDK, KaTeX.

`npm run build` tự chép worker của pdf.js và dữ liệu OCR vào `public/` (script `scripts/copy-pdf-worker.mjs`).

## Companions

Ảnh đại diện mặc định là hình minh họa gốc, đơn giản. Bạn có thể tải ảnh của riêng mình cho từng ô trong Cài đặt; ảnh chỉ lưu trên thiết bị. Ứng dụng không liên kết và không được bảo trợ bởi IVE hay Starship Entertainment.
