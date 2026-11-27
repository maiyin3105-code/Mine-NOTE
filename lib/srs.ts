import type { Flashcard } from "./types";

export type Grade = 0 | 3 | 4 | 5; // again, hard, good, easy
const DAY = 86400000;

/** SM-2 style spaced repetition. Returns the updated card. */
export function review(card: Flashcard, q: Grade, now = Date.now()): Flashcard {
  let { ease, interval, reps, lapses } = card;
  if (q < 3) {
    reps = 0;
    lapses += 1;
    interval = 0; // see again in ~10 minutes
    ease = Math.max(1.3, ease - 0.2);
  } else {
    reps += 1;
    if (reps === 1) interval = q === 5 ? 3 : 1;
    else if (reps === 2) interval = q === 3 ? 3 : 6;
    else interval = Math.round(Math.max(1, interval) * ease * (q === 3 ? 0.8 : q === 5 ? 1.3 : 1));
    ease = Math.max(1.3, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  }
  const due = interval === 0 ? now + 10 * 60000 : now + interval * DAY;
  return { ...card, ease: +ease.toFixed(2), interval, reps, lapses, due, lastReviewed: now };
}

export function preview(card: Flashcard, q: Grade) {
  const n = review(card, q);
  if (n.interval === 0) return "10 phút";
  if (n.interval === 1) return "1 ngày";
  if (n.interval < 30) return `${n.interval} ngày`;
  return `${Math.round(n.interval / 30)} tháng`;
}

export function newCard(deckId: string, front: string, back: string, concept: string, id: string): Flashcard {
  const now = Date.now();
  return { id, deckId, front, back, concept, ease: 2.5, interval: 0, reps: 0, lapses: 0, due: now, lastReviewed: null, createdAt: now };
}

export const isMastered = (c: Flashcard) => c.interval >= 21;
