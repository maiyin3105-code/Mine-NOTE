import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export const MODEL = process.env.AI_MODEL || "claude-opus-5-5";

// Models that support Anthropic's server-side refusal fallback.
const FALLBACK_OK = ["claude-opus-5-5", "claude-opus-5", "claude-fable-5-2", "claude-fable-5-1", "claude-sonnet-5-5"];

export function getClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  return new Anthropic();
}

export function extraParams(): { betas?: string[]; fallbacks?: "default" } {
  return FALLBACK_OK.includes(MODEL) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {};
}

export function notConfigured() {
  return Response.json(
    { error: "not_configured", message: "AI chưa được cấu hình: thiếu ANTHROPIC_API_KEY trên máy chủ (Vercel → Settings → Environment Variables)." },
    { status: 503 },
  );
}

export function errorMessage(e: unknown): { status: number; message: string } {
  if (e instanceof Anthropic.AuthenticationError) return { status: 401, message: "Khóa API không hợp lệ. Kiểm tra lại ANTHROPIC_API_KEY trên Vercel." };
  if (e instanceof Anthropic.PermissionDeniedError) return { status: 403, message: "Khóa API không có quyền dùng mô hình này." };
  if (e instanceof Anthropic.RateLimitError) return { status: 429, message: "Đang gửi quá nhiều yêu cầu hoặc hết hạn mức. Đợi một chút rồi thử lại." };
  if (e instanceof Anthropic.BadRequestError) {
    const m = (e as Error).message || "";
    if (/credit|billing|balance/i.test(m)) return { status: 402, message: "Tài khoản Anthropic hết tín dụng. Nạp thêm tại console.anthropic.com → Billing." };
    if (/too long|context|tokens/i.test(m)) return { status: 400, message: "Nội dung gửi cho AI quá dài. Hãy chọn ít tài liệu hơn hoặc một khoảng trang ngắn hơn." };
    return { status: 400, message: `Yêu cầu không hợp lệ: ${m.slice(0, 200)}` };
  }
  if (e instanceof Anthropic.APIConnectionError) return { status: 502, message: "Không kết nối được tới máy chủ AI. Kiểm tra mạng và thử lại." };
  if (e instanceof Anthropic.APIError) return { status: e.status ?? 500, message: `Lỗi từ máy chủ AI (${e.status}). Thử lại sau ít phút.` };
  return { status: 500, message: "Đã có lỗi không xác định khi gọi AI." };
}

export type Lang = "vi" | "en" | "bilingual";
export type Level = "simple" | "standard" | "advanced";

export function languageRule(lang: Lang) {
  if (lang === "en") return "Write in clear English.";
  if (lang === "bilingual")
    return "Write in Vietnamese, and give the key English academic terms alongside (e.g. “dòng tiền chiết khấu (discounted cash flow)”). Where the source is in English, quote short key phrases in English.";
  return "Viết bằng tiếng Việt tự nhiên, dễ hiểu. Với môn học bằng tiếng Anh, giữ nguyên thuật ngữ chuyên ngành tiếng Anh quan trọng và giải thích bằng tiếng Việt, ví dụ: “Net Present Value (NPV — giá trị hiện tại ròng)”.";
}

export function levelRule(level: Level) {
  if (level === "simple") return "Level: SIMPLE — explain as if to a first-year student: everyday words, one idea at a time, a concrete everyday analogy, minimal jargon.";
  if (level === "advanced") return "Level: ADVANCED — deeper academic explanation: precise terminology, assumptions, limitations, links to theory and edge cases, still well structured.";
  return "Level: STANDARD — a clear university-level explanation with correct terminology.";
}

export const FORMAT_RULES = `FORMAT (very important — readability first):
- Never write long walls of text. Use short sections with "## " headings, short paragraphs (2–4 sentences), and bullet lists.
- Highlight 3–8 key terms per answer with ==double equals== (rendered as a soft highlight). Use **bold** sparingly.
- Use these callout blocks where they fit (a blockquote whose first line is the marker):
  > [!DEFINITION] Term
  > definition text
  Available markers: DEFINITION, KEY (key concept), EXAMPLE, FORMULA, NOTE, WARNING (common mistakes), CASE (case study), SUMMARY, OUTSIDE (supplementary knowledge NOT from the user's sources), CHECK (a question to check understanding).
- Formulas: LaTeX with $...$ inline or $$...$$ on their own line, then explain each symbol in a short list.
- Use GitHub tables for comparisons.
- End longer answers with a short "> [!SUMMARY]" of 2–4 bullets.`;

export const GROUNDING_RULES = `SOURCES & HONESTY:
- The user's own materials are provided inside <sources>, each chunk tagged like [S3] with its document name and page.
- Base your answer primarily on these sources. Cite them inline right after the claim, e.g. "... chi phí vốn bình quân [S2]." Only cite tags that exist.
- Never invent content or claim something is in the user's documents when it is not. If the sources do not contain the answer, say so plainly first (e.g. "Tài liệu của bạn không đề cập trực tiếp đến …"), then you MAY add general knowledge, but put it inside a "> [!OUTSIDE]" block so it is clearly separated.
- If no sources are provided at all, say that you are answering from general knowledge and use OUTSIDE blocks for substantive content.`;
