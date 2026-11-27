# MINE NOTE

*A little space to learn big things.*

Không gian học tập và ghi chép cá nhân, tối ưu cho iPad (Safari, Apple Pencil). Tài liệu, sổ tay, AI Tutor dựa trên nguồn, luyện tập, flashcard lặp lại ngắt quãng, Smart Library và theo dõi tiến độ.

## Cài lên iPad như một ứng dụng (PWA)

1. Mở link Vercel của bạn bằng **Safari** trên iPad.
2. Bấm nút **Chia sẻ** (ô vuông có mũi tên lên) → **Thêm vào MH chính** → **Thêm**.
3. Mở **Mine Note** từ Màn hình chính: ứng dụng chạy toàn màn hình, có màn hình chờ và biểu tượng riêng.

- **Offline:** sau lần mở đầu tiên có mạng, các trang chính và mọi tài liệu/sổ tay đã có được lưu để mở khi không có mạng. AI cần có mạng.
- **Cập nhật:** khi bạn deploy bản mới, ứng dụng hiện thông báo nhỏ “Đã có phiên bản mới” để bạn chọn lúc cập nhật (không tự tải lại khi đang viết).

## My Space: tùy biến giao diện

Cài đặt → **Không gian của tôi**: Theme Studio (7 chủ đề, màu tùy chỉnh có kiểm tra độ tương phản, phông chữ, cỡ, độ đậm, khoảng cách dòng/đoạn, độ rộng, lề, nền khi đọc, căn chữ) với xem trước trực tiếp và Áp dụng / Hủy / Mặc định; sổ tay & bút; bố cục thanh bên, Trang chủ, thanh công cụ, mật độ; chuyển động, âm thanh, lời động viên, bạn đồng hành.
Cài đặt được lưu theo hồ sơ (`settings:<profile>` trong IndexedDB) để sau này mỗi tài khoản có giao diện riêng.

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

`npm run build` tự chép worker của pdf.js và dữ liệu OCR vào `public/` (script `scripts/copy-pdf-worker.mjs`) và tạo service worker `public/sw.js` với mã phiên bản mới (script `scripts/build-sw.mjs`, mẫu ở `scripts/sw-template.js`).

## Companions

Ảnh đại diện mặc định là hình minh họa gốc, đơn giản. Bạn có thể tải ảnh của riêng mình cho từng ô trong Cài đặt; ảnh chỉ lưu trên thiết bị. Ứng dụng không liên kết và không được bảo trợ bởi IVE hay Starship Entertainment.

## Chi phí

Mọi thứ đều miễn phí cho cá nhân: Vercel Hobby, GitHub, thư viện mã nguồn mở, phông chữ Google Fonts (tự host khi build), OCR chạy trên máy, dữ liệu lưu trên thiết bị. Chỉ **AI** (AI Tutor, tóm tắt, tạo quiz) cần khóa API Anthropic trả phí theo lượng dùng; không có khóa thì phần còn lại vẫn chạy đầy đủ.
