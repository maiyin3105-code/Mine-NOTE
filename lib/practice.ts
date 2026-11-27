import type { Attempt, QuizItem } from "./types";

export function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d")
    .replace(/[^\p{L}\p{N}%.\-]+/gu, " ").trim().replace(/\s+/g, " ");
}

export function parseNumber(s: string): number | null {
  let t = s.trim().replace(/\s/g, "");
  const pct = t.endsWith("%");
  t = t.replace(/[^\d.,\-]/g, "");
  if (!t) return null;
  // "1.234,56" or "1,234.56" or "12,5"
  if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (t.includes(",")) t = /,\d{3}$/.test(t) && !/^-?0,/.test(t) ? t.replace(/,/g, "") : t.replace(",", ".");
  const n = Number(t);
  if (!isFinite(n)) return null;
  return pct ? n : n;
}

export interface LocalResult { gradable: boolean; correct: boolean; score: number }

/** Grades objective questions locally. Short/case answers need AI or self-assessment. */
export function gradeLocal(item: QuizItem, answer: string, matching?: number[]): LocalResult {
  switch (item.type) {
    case "mcq": {
      const a = norm(answer), k = norm(item.answer);
      const letter = /^[a-d]$/i.test(item.answer.trim()) ? item.options["abcd".indexOf(item.answer.trim().toLowerCase())] : null;
      const ok = a === k || (letter !== null && a === norm(letter ?? ""));
      return { gradable: true, correct: ok, score: ok ? 1 : 0 };
    }
    case "tf": {
      const truthy = (s: string) => /^(true|dung|đúng|d|t|yes|1)$/i.test(norm(s));
      const ok = truthy(answer) === truthy(item.answer);
      return { gradable: true, correct: ok, score: ok ? 1 : 0 };
    }
    case "fill": {
      const a = norm(answer);
      const ok = !!a && [item.answer, ...item.acceptable].some((x) => norm(x) === a);
      return { gradable: true, correct: ok, score: ok ? 1 : 0 };
    }
    case "calculation": {
      const a = parseNumber(answer), k = parseNumber(item.answer);
      if (a === null || k === null) return { gradable: true, correct: false, score: 0 };
      const ok = Math.abs(a - k) <= Math.max(0.01, Math.abs(k) * 0.01);
      return { gradable: true, correct: ok, score: ok ? 1 : 0 };
    }
    case "matching": {
      const n = item.options.length;
      const right = (matching ?? []).filter((v, i) => v === i).length;
      return { gradable: true, correct: right === n, score: n ? right / n : 0 };
    }
    default:
      return { gradable: false, correct: false, score: 0 };
  }
}

export interface ConceptStat { concept: string; attempts: number; correct: number; accuracy: number; recentWrong: number; lastAt: number; status: "mastered" | "learning" | "weak" }

export function conceptStats(attempts: Attempt[]): ConceptStat[] {
  const by: Record<string, Attempt[]> = {};
  for (const a of attempts) {
    const k = a.concept?.trim() || "Khác";
    (by[k] ??= []).push(a);
  }
  return Object.entries(by).map(([concept, list]) => {
    list.sort((a, b) => a.at - b.at);
    const correct = list.filter((a) => a.correct).length;
    const last3 = list.slice(-3);
    const recentWrong = list.slice(-5).filter((a) => !a.correct).length;
    const accuracy = correct / list.length;
    const status: ConceptStat["status"] =
      list.length >= 3 && last3.every((a) => a.correct) ? "mastered" : (list.length >= 2 && accuracy < 0.6) || recentWrong >= 2 ? "weak" : "learning";
    return { concept, attempts: list.length, correct, accuracy, recentWrong, lastAt: list[list.length - 1].at, status };
  }).sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts);
}

export const TYPE_LABEL: Record<string, string> = {
  mcq: "Trắc nghiệm", tf: "Đúng / Sai", fill: "Điền khuyết", short: "Trả lời ngắn", matching: "Nối cặp", calculation: "Bài tính", case: "Tình huống",
};

export function shuffle<T>(a: T[]): T[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
