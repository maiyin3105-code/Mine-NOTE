// Small, soft sound effects synthesised with the Web Audio API (no audio files, no cost).
import type { CompanionEvent } from "./companions";

let ctx: AudioContext | null = null;
function ac() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq: number, start: number, dur: number, vol: number, type: OscillatorType = "sine") {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

const SOUNDS: Record<CompanionEvent | "tap", [number, number, number][]> = {
  // [frequency Hz, start s, duration s]
  correct: [[784, 0, 0.18], [1175, 0.09, 0.28]],
  incorrect: [[330, 0, 0.22], [294, 0.12, 0.3]],
  lesson: [[523, 0, 0.2], [659, 0.1, 0.2], [784, 0.2, 0.35]],
  goal: [[523, 0, 0.2], [659, 0.1, 0.2], [784, 0.2, 0.2], [1047, 0.32, 0.5]],
  milestone: [[659, 0, 0.2], [880, 0.12, 0.4]],
  streak: [[587, 0, 0.18], [880, 0.1, 0.35]],
  tap: [[880, 0, 0.08]],
};

export function playSound(event: CompanionEvent | "tap", volume = 0.5) {
  const v = 0.18 * Math.max(0, Math.min(1, volume));
  for (const [f, s, d] of SOUNDS[event] ?? []) tone(f, s, d, v, event === "incorrect" ? "triangle" : "sine");
}
