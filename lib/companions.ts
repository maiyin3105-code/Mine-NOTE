// Optional study companions. Illustrations are original, generic artwork drawn in code —
// no photos or likenesses. Users can upload their own images for each slot.

export type CompanionEvent = "correct" | "incorrect" | "lesson" | "goal" | "milestone" | "streak";

export interface Companion {
  id: string;
  name: string;
  hair: string;
  skin: string;
  bg: string;
  accent: string;
  style: "long" | "bob" | "pony" | "wavy" | "bun" | "short";
  item: "star" | "bow" | "headphones" | "glasses" | "flower" | "heart";
}

export const COMPANIONS: Companion[] = [
  { id: "wonyoung", name: "Wonyoung", hair: "#3b2a26", skin: "#f3dcc8", bg: "#efe2e2", accent: "#c98f9a", style: "long", item: "bow" },
  { id: "yujin", name: "Yujin", hair: "#2f2421", skin: "#f1d8c2", bg: "#e3e8ea", accent: "#526b79", style: "pony", item: "star" },
  { id: "rei", name: "Rei", hair: "#4a3327", skin: "#f4dcc6", bg: "#ece6da", accent: "#c5a66d", style: "bob", item: "headphones" },
  { id: "liz", name: "Liz", hair: "#5b3a2c", skin: "#f2d9c4", bg: "#e8e4ee", accent: "#8a7aa8", style: "wavy", item: "flower" },
  { id: "gaeul", name: "Gaeul", hair: "#352621", skin: "#efd5bf", bg: "#e6ebe2", accent: "#6f7d63", style: "short", item: "glasses" },
  { id: "leeseo", name: "Leeseo", hair: "#40302a", skin: "#f5dfcb", bg: "#f2e7da", accent: "#d08b6a", style: "bun", item: "heart" },
];

export function companionSvg(c: Companion): string {
  const hairBack: Record<Companion["style"], string> = {
    long: `<path d="M30 52c0-22 12-34 30-34s30 12 30 34v40H30z" fill="${c.hair}"/>`,
    pony: `<path d="M34 50c0-20 11-30 26-30s26 10 26 30v10H34z" fill="${c.hair}"/><path d="M84 40c14 4 16 22 10 38-3-10-8-16-14-20z" fill="${c.hair}"/>`,
    bob: `<path d="M32 52c0-21 12-32 28-32s28 11 28 32v20c0 4-4 6-8 6H40c-4 0-8-2-8-6z" fill="${c.hair}"/>`,
    wavy: `<path d="M30 54c0-22 12-35 30-35s30 13 30 35c0 10 4 16 0 26-4 8-10 6-12 12H42c-2-6-8-4-12-12-4-10 0-16 0-26z" fill="${c.hair}"/>`,
    short: `<path d="M34 52c0-20 11-31 26-31s26 11 26 31v6H34z" fill="${c.hair}"/>`,
    bun: `<circle cx="60" cy="17" r="11" fill="${c.hair}"/><path d="M34 52c0-20 11-31 26-31s26 11 26 31v6H34z" fill="${c.hair}"/>`,
  };
  const fringe = `<path d="M38 46c4-14 14-20 22-20 10 0 20 6 22 20-8-6-16-8-22-8s-14 2-22 8z" fill="${c.hair}"/>`;
  const items: Record<Companion["item"], string> = {
    star: `<path d="M96 22l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="${c.accent}"/>`,
    bow: `<path d="M76 28l10-6v14zM76 28l-10-6v14z" fill="${c.accent}"/><circle cx="76" cy="29" r="3" fill="${c.accent}"/>`,
    headphones: `<path d="M34 54c0-20 12-32 26-32s26 12 26 32" stroke="${c.accent}" stroke-width="4" fill="none"/><rect x="28" y="50" width="10" height="16" rx="4" fill="${c.accent}"/><rect x="82" y="50" width="10" height="16" rx="4" fill="${c.accent}"/>`,
    glasses: `<circle cx="51" cy="56" r="7" stroke="${c.accent}" stroke-width="2.2" fill="none"/><circle cx="69" cy="56" r="7" stroke="${c.accent}" stroke-width="2.2" fill="none"/><path d="M58 56h4" stroke="${c.accent}" stroke-width="2.2"/>`,
    flower: `<g fill="${c.accent}"><circle cx="38" cy="32" r="4"/><circle cx="45" cy="30" r="4"/><circle cx="41" cy="24" r="4"/><circle cx="34" cy="26" r="4"/></g><circle cx="40" cy="28" r="2.5" fill="#f4eee4"/>`,
    heart: `<path d="M98 30c-4-6-12-2-8 4l8 8 8-8c4-6-4-10-8-4z" fill="${c.accent}"/>`,
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <rect width="120" height="120" fill="${c.bg}"/>
  <circle cx="60" cy="140" r="58" fill="${c.accent}" opacity="0.85"/>
  ${hairBack[c.style]}
  <rect x="53" y="70" width="14" height="14" rx="5" fill="${c.skin}"/>
  <ellipse cx="60" cy="54" rx="21" ry="23" fill="${c.skin}"/>
  ${fringe}
  <path d="M51 58q2 2 4 0M65 58q2 2 4 0" stroke="#4b3028" stroke-width="1.8" fill="none" stroke-linecap="round"/>
  <circle cx="48" cy="64" r="3" fill="#e9a99a" opacity=".5"/><circle cx="72" cy="64" r="3" fill="#e9a99a" opacity=".5"/>
  <path d="M56 67q4 3 8 0" stroke="#a35d44" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <rect x="38" y="92" width="44" height="22" rx="3" fill="#fbf8f2" stroke="#d5c1a4"/><path d="M60 92v22" stroke="#d5c1a4"/>
  ${items[c.item]}
</svg>`;
}

export const companionDataUrl = (c: Companion) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(companionSvg(c))}`;

const MSG: Record<"vi" | "en", Record<CompanionEvent, string[]>> = {
  vi: {
    correct: ["Đúng rồi! Bạn làm tốt lắm.", "Chính xác! Cứ giữ nhịp này nhé.", "Tuyệt! Kiến thức này của bạn rồi đó.", "Hay quá, trả lời rất chắc!", "Đúng luôn! Mình tự hào về bạn."],
    incorrect: ["Không sao đâu, sai là để nhớ lâu hơn.", "Gần đúng rồi! Đọc lại giải thích rồi thử lại nhé.", "Bình tĩnh nha, mình cùng xem lại khái niệm này.", "Mỗi lần sai là một bước tiến. Cố lên!", "Thử lại lần nữa, bạn làm được mà."],
    lesson: ["Xong một bài rồi! Nghỉ hai phút uống nước nhé.", "Hoàn thành bài học, giỏi quá!", "Thêm một phần kiến thức vào thư viện của bạn rồi."],
    goal: ["Bạn đạt mục tiêu hôm nay rồi! Tuyệt vời!", "Mục tiêu học hôm nay: hoàn thành! Thưởng cho mình chút gì nhé.", "Hôm nay bạn đã rất chăm chỉ. Mình tự hào lắm!"],
    milestone: ["Một cột mốc mới! Bạn tiến bộ thật sự đó.", "Wow, cột mốc đáng nhớ! Tiếp tục tỏa sáng nhé."],
    streak: ["Bạn học đều đặn nhiều ngày liền rồi, đáng nể thật!", "Sự kiên trì của bạn đang được đền đáp đó."],
  },
  en: {
    correct: ["Correct! Nicely done.", "That's right! Keep this pace.", "Great job, you've got this concept.", "Spot on!", "Yes! So proud of you."],
    incorrect: ["That's okay — mistakes help you remember.", "Almost! Read the explanation and try again.", "Let's look at this concept once more together.", "Every mistake is a step forward.", "Try again, you can do it."],
    lesson: ["Lesson complete! Take a short water break.", "Another lesson done — well done!", "More knowledge added to your library."],
    goal: ["You hit today's goal! Amazing!", "Daily goal complete. Treat yourself a little!", "You worked so hard today. Proud of you!"],
    milestone: ["A new milestone! Real progress.", "What a milestone! Keep shining."],
    streak: ["You've studied consistently for days — impressive!", "Your consistency is paying off."],
  },
};

export function pickMessage(event: CompanionEvent, lang: "vi" | "en" | "ko-mix") {
  const l = lang === "en" ? "en" : "vi";
  const list = MSG[l][event];
  let m = list[Math.floor(Math.random() * list.length)];
  if (lang === "ko-mix") {
    const tails = [" 화이팅!", " 잘했어!", " 최고야!"];
    m += tails[Math.floor(Math.random() * tails.length)];
  }
  return m;
}

export const EVENT_LABEL: Record<CompanionEvent, string> = {
  correct: "Trả lời đúng",
  incorrect: "Trả lời sai",
  lesson: "Hoàn thành bài",
  goal: "Đạt mục tiêu ngày",
  milestone: "Cột mốc",
  streak: "Kiên trì nhiều ngày",
};

/** Fire a companion moment from anywhere in the app. */
export function cheer(event: CompanionEvent) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("kd-companion", { detail: { event } }));
}
