"use client";
import { useSyncExternalStore } from "react";
import type { PenKind, Stroke } from "./types";

export interface PenSpec {
  id: PenKind;
  name: string;
  /** Five stroke sizes, in per-mille of page width (800px page: 1 = 0.8px). */
  sizes: number[];
  defaultSize: number; // index into sizes
  defaultOpacity: number;
}

export const PENS: PenSpec[] = [
  { id: "pen", name: "Bút bi", sizes: [1.0, 1.6, 2.4, 3.4, 5], defaultSize: 1, defaultOpacity: 1 },
  { id: "fountain", name: "Bút mực", sizes: [1.4, 2.2, 3.2, 4.6, 6.5], defaultSize: 1, defaultOpacity: 1 },
  { id: "pencil", name: "Bút chì", sizes: [1.0, 1.6, 2.4, 3.4, 5], defaultSize: 1, defaultOpacity: 0.85 },
  { id: "marker", name: "Bút lông", sizes: [2.5, 4, 6, 9, 13], defaultSize: 1, defaultOpacity: 1 },
  { id: "highlighter", name: "Bút dạ quang", sizes: [10, 15, 22, 30, 40], defaultSize: 2, defaultOpacity: 0.55 },
];
export const penSpec = (k: PenKind) => PENS.find((p) => p.id === k) ?? PENS[0];

/** Effective opacity of a stroke (older strokes have none saved). */
export const strokeOpacity = (s: Stroke) => s.opacity ?? (s.tool === "highlighter" ? 0.55 : 1);

/* ---------------- Ruler ----------------
   One ruler for the whole screen (like a real ruler lying on the iPad).
   Position is in viewport (client) pixels so it stays put while pages scroll under it. */

export interface RulerState { on: boolean; cx: number; cy: number; angle: number; length: number; thick: number }

let ruler: RulerState = { on: false, cx: 0, cy: 0, angle: 0, length: 1000, thick: 64 };
const subs = new Set<() => void>();
export const getRuler = () => ruler;
export function setRuler(patch: Partial<RulerState>) {
  ruler = { ...ruler, ...patch };
  subs.forEach((f) => f());
}
export function toggleRuler() {
  if (ruler.on) return setRuler({ on: false });
  // almost the whole width of the screen, so one stroke can cross a full page
  const len = Math.round(window.innerWidth * 0.94);
  setRuler({ on: true, cx: window.innerWidth / 2, cy: window.innerHeight * 0.45, length: len });
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const serverRuler = ruler;
export const useRuler = () => useSyncExternalStore(subscribe, getRuler, () => serverRuler);

/** If a client point is close to one of the ruler's long edges, returns that edge as a line (point + unit direction). */
export function rulerEdgeNear(x: number, y: number, reach = 30): { px: number; py: number; dx: number; dy: number } | null {
  const r = ruler;
  if (!r.on) return null;
  const a = (r.angle * Math.PI) / 180;
  const dx = Math.cos(a), dy = Math.sin(a);
  const nx = -dy, ny = dx;
  const rx = x - r.cx, ry = y - r.cy;
  const along = rx * dx + ry * dy;
  const across = rx * nx + ry * ny;
  if (Math.abs(along) > r.length / 2 + 20) return null;
  const half = r.thick / 2;
  for (const side of [-1, 1]) {
    const d = across - side * half;
    // only from the outside of the ruler, or a little inside it
    if (Math.abs(d) < reach && side * d > -half) {
      return { px: r.cx + nx * side * half, py: r.cy + ny * side * half, dx, dy };
    }
  }
  return null;
}

/* ---------------- Lasso clipboard (shared between pages) ---------------- */
let clip: Stroke[] = [];
const clipSubs = new Set<() => void>();
export const getClip = () => clip;
export function setClip(s: Stroke[]) { clip = s; clipSubs.forEach((f) => f()); }
const subscribeClip = (f: () => void) => { clipSubs.add(f); return () => { clipSubs.delete(f); }; };
const emptyClip: Stroke[] = [];
export const useClip = () => useSyncExternalStore(subscribeClip, getClip, () => emptyClip);
