"use client";
import { useEffect, useRef, useState } from "react";
import { Copy, CopyPlus, Scissors, Trash2, ClipboardPaste } from "lucide-react";
import type { InkPoint, PenKind, Stroke } from "@/lib/types";
import { uid } from "@/lib/db";
import { getClip, rulerEdgeNear, setClip, strokeOpacity, useClip } from "@/lib/ink";

export type InkTool = "none" | PenKind | "eraser" | "lasso" | "text" | "sticky" | "select";
export const isPen = (t: InkTool | string): t is PenKind => t === "pen" || t === "fountain" || t === "pencil" || t === "marker" || t === "highlighter";

interface Props {
  width: number; // displayed CSS px
  height: number;
  strokes: Stroke[];
  tool: InkTool;
  color: string;
  size: number; // in "per-mille" of page width
  /** 0..1 */
  opacity?: number;
  penOnly: boolean;
  onChange: (strokes: Stroke[]) => void;
  /** @deprecated fingers now scroll natively. */
  scrollEl?: () => HTMLElement | null;
  /** Called for a tap in "none" mode, with normalised coordinates (used for sticky notes). */
  onTap?: (x: number, y: number) => void;
  tapMode?: boolean;
  /** Eraser radius, relative to page width (default 0.012). */
  eraserRadius?: number;
  /** "partial": erase only where the eraser passes (like a real eraser). "stroke": remove whole strokes. */
  eraserMode?: "partial" | "stroke";
  /** False when the page is far off-screen: canvases are shrunk to free memory. */
  visible?: boolean;
}

export const ERASER_SIZES = [{ label: "Nhỏ", r: 0.006 }, { label: "Vừa", r: 0.016 }, { label: "To", r: 0.032 }];

/** Inserts points so that no gap between neighbours is larger than `step`. */
function densify(pts: InkPoint[], step: number): InkPoint[] {
  const out: InkPoint[] = [];
  for (let i = 0; i < pts.length; i++) {
    const b = pts[i];
    if (i > 0) {
      const a = pts[i - 1];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.floor(d / step);
      for (let k = 1; k <= n; k++) {
        const t = k / (n + 1);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, p: a.p + (b.p - a.p) * t });
      }
    }
    out.push(b);
  }
  return out;
}

/** Bounding box of a stroke's points [minX, minY, maxX, maxY], worked out once per stroke. */
const bbCache = new WeakMap<InkPoint[], [number, number, number, number]>();
function bbOf(s: Stroke): [number, number, number, number] {
  let b = bbCache.get(s.points);
  if (!b) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const q of s.points) { if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x; if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y; }
    b = [minX, minY, maxX, maxY];
    bbCache.set(s.points, b);
  }
  return b;
}
const near = (s: Stroke, c: InkPoint, reach: number) => {
  const [minX, minY, maxX, maxY] = bbOf(s);
  return !(c.x < minX - reach || c.x > maxX + reach || c.y < minY - reach || c.y > maxY + reach);
};

/** Cuts away the parts of a stroke inside the eraser circle; returns the remaining pieces. */
function cutStroke(s: Stroke, c: InkPoint, r: number): Stroke[] | null {
  const reach = r + s.width / 2000;
  if (!near(s, c, reach)) return null; // not touched
  const pts = densify(s.points, Math.max(0.0015, r / 3));
  if (!pts.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < reach)) return null;
  const pieces: Stroke[] = [];
  let run: InkPoint[] = [];
  const flush = () => {
    if (run.length >= 2) pieces.push({ ...s, id: uid(), points: run });
    run = [];
  };
  for (const q of pts) {
    if (Math.hypot(q.x - c.x, q.y - c.y) < reach) flush();
    else run.push(q);
  }
  flush();
  return pieces;
}

/** True while a pen, eraser, lasso or selection drag is in use (and briefly after), so saving can wait for a pause. */
let inkDown = false;
let inkMovedAt = 0;
export function inkBusy() { return inkDown || performance.now() - inkMovedAt < 400; }

const MAX_AREA = 12_000_000; // keep under iPad Safari canvas limits

function canvasScale(w: number, h: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  return Math.min(dpr, Math.sqrt(MAX_AREA / Math.max(1, w * h)));
}

/* ---------------- drawing ---------------- */

/** Width of segment i (from point i-1 to point i) for the pressure-sensitive pens. */
function segWidth(s: Stroke, a: InkPoint, b: InkPoint, base: number) {
  const p = (a.p + b.p) / 2;
  return Math.max(0.6, base * (0.75 + p * 0.5)); // ballpoint: steady line
}

// Broad fountain-pen nib held at about 40° (like a calligraphy pen): moving along the nib gives a hairline,
// moving across it gives the full width. Pressure widens the nib a little more.
const NIB_X = Math.cos((-40 * Math.PI) / 180), NIB_Y = Math.sin((-40 * Math.PI) / 180);
const nibHalf = (base: number, p: number) => base * 1.1 * (0.5 + p);

/** Fountain pen: one filled shape swept by a flat nib along the whole stroke (no seams), plus a thin core so hairlines never vanish. */
function drawFountain(ctx: CanvasRenderingContext2D, pts: InkPoint[], base: number, W: number) {
  const m = (u: InkPoint, v: InkPoint): InkPoint => ({ x: (u.x + v.x) / 2, y: (u.y + v.y) / 2, p: (u.p + v.p) / 2 });
  // sample the same smooth curve as the other pens: quadratic through midpoints
  const path: { x: number; y: number; h: number }[] = [];
  const push = (q: InkPoint) => path.push({ x: q.x * W, y: q.y * W, h: nibHalf(base, q.p) });
  push(pts[0]);
  for (let i = 1; i < pts.length; i++) {
    const a = i >= 2 ? m(pts[i - 2], pts[i - 1]) : pts[i - 1];
    const c = pts[i - 1];
    const b = i === pts.length - 1 ? pts[i] : m(pts[i - 1], pts[i]);
    for (let k = 1; k <= 4; k++) {
      const t = k / 4, u = 1 - t;
      push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y, p: u * u * a.p + 2 * u * t * c.p + t * t * b.p });
    }
  }
  ctx.beginPath();
  path.forEach((q, i) => (i ? ctx.lineTo(q.x + NIB_X * q.h, q.y + NIB_Y * q.h) : ctx.moveTo(q.x + NIB_X * q.h, q.y + NIB_Y * q.h)));
  for (let i = path.length - 1; i >= 0; i--) ctx.lineTo(path[i].x - NIB_X * path[i].h, path[i].y - NIB_Y * path[i].h);
  ctx.closePath();
  ctx.fill("nonzero");
  // the nib edge also leaves ink at every step (fills the gaps where the outline folds over itself)
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    ctx.beginPath();
    ctx.moveTo(a.x + NIB_X * a.h, a.y + NIB_Y * a.h);
    ctx.lineTo(b.x + NIB_X * b.h, b.y + NIB_Y * b.h);
    ctx.lineTo(b.x - NIB_X * b.h, b.y - NIB_Y * b.h);
    ctx.lineTo(a.x - NIB_X * a.h, a.y - NIB_Y * a.h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.lineWidth = Math.max(0.6, base * 0.28);
  ctx.beginPath();
  path.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
  ctx.stroke();
}

/** Grainy pencil texture in the stroke's colour (cached per canvas and colour). */
const grain = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern | null>>();
function pencilPattern(ctx: CanvasRenderingContext2D, color: string) {
  let m = grain.get(ctx);
  if (!m) { m = new Map(); grain.set(ctx, m); }
  if (m.has(color)) return m.get(color)!;
  const n = 64;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.fillRect(0, 0, 1, 1);
  const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
  const img = g.createImageData(n, n);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < n * n; i++) {
    img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b;
    const v = rnd();
    img.data[i * 4 + 3] = v < 0.12 ? 90 : 170 + Math.round(rnd() * 85);
  }
  g.putImageData(img, 0, 0);
  const pat = ctx.createPattern(c, "repeat");
  m.set(color, pat);
  return pat;
}

/** Draws segment i of a pressure-sensitive stroke with a smooth curve. */
function penSegment(ctx: CanvasRenderingContext2D, s: Stroke, i: number, base: number, W: number, _alpha?: number) {
  const pts = s.points;
  const a = pts[i - 1], b = pts[i];
  ctx.lineWidth = segWidth(s, a, b, base);
  ctx.beginPath();
  if (i >= 2) {
    const z = pts[i - 2];
    ctx.moveTo(((z.x + a.x) / 2) * W, ((z.y + a.y) / 2) * W);
    ctx.quadraticCurveTo(a.x * W, a.y * W, ((a.x + b.x) / 2) * W, ((a.y + b.y) / 2) * W);
  } else {
    ctx.moveTo(a.x * W, a.y * W);
    ctx.lineTo(b.x * W, b.y * W);
  }
  ctx.stroke();
}

function penStyle(ctx: CanvasRenderingContext2D, s: Stroke) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
}

function penDot(ctx: CanvasRenderingContext2D, pt: InkPoint, base: number, W: number) {
  ctx.beginPath();
  ctx.arc(pt.x * W, pt.y * W, base * 0.5, 0, Math.PI * 2);
  ctx.fill();
}

/** One smooth path through all points (marker & highlighter: even width, no dark overlaps). */
function smoothPath(ctx: CanvasRenderingContext2D, pts: InkPoint[], W: number) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x * W, pts[0].y * W);
  if (pts.length === 1) { ctx.lineTo(pts[0].x * W + 0.01, pts[0].y * W); return; }
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    ctx.quadraticCurveTo(a.x * W, a.y * W, ((a.x + b.x) / 2) * W, ((a.y + b.y) / 2) * W);
  }
  const l = pts[pts.length - 1];
  ctx.lineTo(l.x * W, l.y * W);
}

let scratch: HTMLCanvasElement | null = null;

/** Draws a stroke. `alphaOverride` = draw at this alpha instead of the stroke's own (used for live drawing). */
export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, W: number, alphaOverride?: number) {
  const pts = s.points;
  if (!pts.length) return;
  const base = (s.width / 1000) * W;
  const op = alphaOverride ?? strokeOpacity(s);
  ctx.save();
  penStyle(ctx, s);
  if (s.tool === "highlighter" || s.tool === "marker" || s.tool === "pencil") {
    ctx.globalAlpha = op;
    if (s.tool === "highlighter") ctx.lineCap = "butt";
    ctx.lineWidth = base;
    if (s.tool === "pencil") {
      // one continuous path (no dotted joins), width from the average pressure, grainy graphite texture
      const avg = pts.reduce((t, q) => t + q.p, 0) / pts.length;
      ctx.lineWidth = Math.max(0.6, base * (0.6 + avg * 0.6));
      const pat = pencilPattern(ctx, s.color);
      if (pat) ctx.strokeStyle = pat;
    }
    smoothPath(ctx, pts, W);
    ctx.stroke();
  } else if (op < 0.999) {
    // semi-transparent pen: draw opaque on a scratch canvas, then copy it over at the chosen opacity
    const k = ctx.getTransform().a || 1;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const q of pts) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
    const pad = base * 2 + 2;
    const bx = minX * W - pad, by = minY * W - pad;
    const bw = Math.ceil(((maxX - minX) * W + pad * 2) * k), bh = Math.ceil(((maxY - minY) * W + pad * 2) * k);
    if (bw > 0 && bh > 0 && bw * bh < 16_000_000) {
      scratch = scratch ?? document.createElement("canvas");
      scratch.width = bw; scratch.height = bh;
      const sc = scratch.getContext("2d")!;
      sc.setTransform(k, 0, 0, k, -bx * k, -by * k);
      penStyle(sc, s);
      if (pts.length === 1) penDot(sc, pts[0], base, W);
      else if (s.tool === "fountain") drawFountain(sc, pts, base, W);
      else for (let i = 1; i < pts.length; i++) penSegment(sc, s, i, base, W, 1);
      const t = ctx.getTransform();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = op;
      ctx.drawImage(scratch, bx * k + t.e, by * k + t.f);
      scratch.width = scratch.height = 1;
    }
  } else {
    ctx.globalAlpha = op;
    if (pts.length === 1) penDot(ctx, pts[0], base, W);
    else if (s.tool === "fountain") drawFountain(ctx, pts, base, W);
    else for (let i = 1; i < pts.length; i++) penSegment(ctx, s, i, base, W, op);
  }
  ctx.restore();
}

const round = (p: InkPoint): InkPoint => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4), p: +p.p.toFixed(2) });

/* While any ink layer is in a drawing mode, stop iPad text selection / callouts
   (a resting palm used to select the whole page in blue). */
let inkingCount = 0;
const blockSelect = (e: Event) => e.preventDefault();
function setInking(on: boolean) {
  inkingCount += on ? 1 : -1;
  const b = document.body;
  if (inkingCount > 0 && !b.classList.contains("inking")) {
    b.classList.add("inking");
    document.addEventListener("selectstart", blockSelect);
    window.getSelection()?.removeAllRanges();
  } else if (inkingCount <= 0) {
    inkingCount = 0;
    b.classList.remove("inking");
    document.removeEventListener("selectstart", blockSelect);
  }
}

/* ---------------- lasso helpers ---------------- */
function inPoly(pt: InkPoint, poly: InkPoint[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
interface Box { x: number; y: number; w: number; h: number }
function boundsOf(list: Stroke[]): Box | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of list) {
    const r = s.width / 2000;
    for (const q of s.points) { minX = Math.min(minX, q.x - r); maxX = Math.max(maxX, q.x + r); minY = Math.min(minY, q.y - r); maxY = Math.max(maxY, q.y + r); }
  }
  if (!isFinite(minX)) return null;
  const pad = 0.008;
  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
}
const shift = (s: Stroke, dx: number, dy: number, newId = false): Stroke => ({
  ...s, id: newId ? uid() : s.id, points: s.points.map((q) => round({ x: q.x + dx, y: q.y + dy, p: q.p })),
});

export default function InkLayer({ width, height, strokes, tool, color, size, opacity = 1, penOnly, onChange, onTap, tapMode, eraserRadius = 0.016, eraserMode = "partial", visible = true }: Props) {
  const hlRef = useRef<HTMLCanvasElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const hlSnap = useRef<HTMLCanvasElement | null>(null);
  const cursorBox = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const liveCtx = useRef<CanvasRenderingContext2D | null>(null);
  const cur = useRef<Stroke | null>(null);
  const drawnTo = useRef(0); // pen: segments already drawn on the live canvas
  const raf = useRef(0);
  const erasing = useRef<{ list: Stroke[]; changed: boolean; dirty: boolean; last: InkPoint | null; cursor: InkPoint | null; rect: Box | null } | null>(null);
  const lasso = useRef<InkPoint[] | null>(null);
  const snap = useRef<{ px: number; py: number; dx: number; dy: number } | null>(null);
  const [sel, setSel] = useState<{ ids: string[]; box: Box } | null>(null);
  // Moving a selection: the selected strokes are drawn once into a picture that is slid around while dragging,
  // without React re-rendering or redrawing every stroke on each finger movement.
  const [drag, setDragging] = useState(false);
  const dragOff = useRef({ dx: 0, dy: 0 });
  const dragImg = useRef<{ c: HTMLCanvasElement; x: number; y: number } | null>(null);
  const dragDrawn = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragRaf = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; y: number; id: number } | null>(null);
  const [pasteAt, setPasteAt] = useState<InkPoint | null>(null);
  const clip = useClip();
  // Layout width of the layer: differs from `width` (on-screen px) when a parent is scaled with CSS transform (notebook).
  const wrapRef = useRef<HTMLDivElement>(null);
  const [cssW, setCssW] = useState(width);
  useEffect(() => { if (wrapRef.current?.offsetWidth) setCssW(wrapRef.current.offsetWidth); }, [width, sel, pasteAt]);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const lastEmitted = useRef<Stroke[] | null>(null);
  /** The strokes currently drawn on the canvases (null: unknown, redraw everything). */
  const shown = useRef<Stroke[] | null>(null);
  const sized = useRef("");
  const penDown = useRef(false);
  const lastPen = useRef(0);
  const opts = useRef({ penOnly, active: false, tap: false });

  const active = tool !== "none" || !!tapMode;
  // The highlighter layer is blended onto the page, which costs the browser on every frame;
  // leave it out entirely when the page has no highlighter strokes.
  const hasHl = tool === "highlighter" || strokes.some((s) => s.tool === "highlighter");
  const drawing = tool !== "none" && !tapMode;
  opts.current = { penOnly, active, tap: !!tapMode };

  const getLive = () => {
    const c = liveRef.current;
    if (!c) return null;
    if (!liveCtx.current) liveCtx.current = c.getContext("2d", { desynchronized: true }) as CanvasRenderingContext2D;
    return liveCtx.current;
  };

  const ctxOf = (c: HTMLCanvasElement | null) => {
    if (!c || !c.width) return null;
    const k = c.width / width;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    return ctx;
  };

  /** Highlighter strokes live on their own canvas, blended with "multiply" so text underneath stays crisp. */
  const redrawHl = (list: Stroke[], extra?: Stroke | null, hide?: Set<string>) => {
    const ctx = ctxOf(hlRef.current);
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    for (const s of list) if (s.tool === "highlighter" && !hide?.has(s.id)) drawStroke(ctx, s, width);
    if (extra) drawStroke(ctx, extra, width);
  };
  /** Redraws only one area of the page (normalised box), so erasing stays fast on full pages. */
  const redrawArea = (list: Stroke[], r: Box) => {
    const pad = 2;
    const x = r.x * width - pad, y = r.y * width - pad, w = r.w * width + pad * 2, h = r.h * width + pad * 2;
    const hit = (st: Stroke) => {
      const [a, b, c, d] = bbOf(st);
      const m = (st.width / 1000) * 2; // stroke thickness (with room for pressure), relative to page width
      return !(c + m < r.x || a - m > r.x + r.w || d + m < r.y || b - m > r.y + r.h);
    };
    for (const [canvas, hl] of [[hlRef.current, true], [baseRef.current, false]] as const) {
      const ctx = ctxOf(canvas);
      if (!ctx) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.clearRect(x, y, w, h);
      for (const st of list) if ((st.tool === "highlighter") === hl && hit(st)) drawStroke(ctx, st, width);
      ctx.restore();
    }
  };
  const growRect = (e: { rect: Box | null }, x0: number, y0: number, x1: number, y1: number) => {
    const r = e.rect;
    if (!r) { e.rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; return; }
    const nx = Math.min(r.x, x0), ny = Math.min(r.y, y0);
    e.rect = { x: nx, y: ny, w: Math.max(r.x + r.w, x1) - nx, h: Math.max(r.y + r.h, y1) - ny };
  };

  /** Area covered by some strokes (normalised by page width), with room for their thickness. */
  const areaOf = (list: Stroke[]): Box | null => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const st of list) {
      const [x0, y0, x1, y1] = bbOf(st);
      const m = (st.width / 1000) * 2 + 0.004;
      if (x0 - m < a) a = x0 - m; if (y0 - m < b) b = y0 - m; if (x1 + m > c) c = x1 + m; if (y1 + m > d) d = y1 + m;
    }
    return a <= c ? { x: a, y: b, w: c - a, h: d - b } : null;
  };
  /** Redraws only where `next` differs from what is on screen (`prev`): the area of strokes that went away and
   *  the area of strokes that came in. Redrawing every stroke of a full page is what made undo and moves stutter. */
  const redrawDiff = (prev: Stroke[], next: Stroke[]) => {
    const was = new Set(prev), now = new Set(next);
    const gone = prev.filter((st) => !now.has(st)), added = next.filter((st) => !was.has(st));
    const areas = [areaOf(gone), areaOf(added)].filter((r): r is Box => !!r);
    const pageArea = (height / Math.max(1, width)) * 1; // page area in width² units
    if (areas.reduce((t, r) => t + r.w * r.h, 0) > pageArea * 0.5) { redrawBase(next); return; }
    for (const r of areas) redrawArea(next, r);
  };

  const redrawBase = (list: Stroke[], hide?: Set<string>) => {
    redrawHl(list, null, hide);
    const ctx = ctxOf(baseRef.current);
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    for (const s of list) if (s.tool !== "highlighter" && !hide?.has(s.id)) drawStroke(ctx, s, width);
  };

  // size canvases + redraw committed strokes (skipped when we just drew the new stroke ourselves)
  useEffect(() => {
    const c = baseRef.current, live = liveRef.current, hl = hlRef.current;
    if (!c || !live || !hl) return;
    if (!visible || width < 1 || height < 1) {
      c.width = c.height = live.width = live.height = hl.width = hl.height = 0;
      sized.current = "";
      shown.current = null;
      return;
    }
    const k = canvasScale(width, height);
    // the highlighter layer only takes memory when the page uses the highlighter
    const key = `${Math.round(width * k)}x${Math.round(height * k)}${hasHl ? "+hl" : ""}`;
    if (key !== sized.current) {
      c.width = live.width = Math.round(width * k);
      c.height = live.height = Math.round(height * k);
      hl.width = hasHl ? c.width : 0;
      hl.height = hasHl ? c.height : 0;
      sized.current = key;
    } else if (strokes === shown.current) {
      return; // already on screen (e.g. the stroke we just drew ourselves)
    } else if (shown.current) {
      // e.g. undo / redo: only the strokes that changed
      redrawDiff(shown.current, strokes);
      shown.current = strokes;
      return;
    }
    redrawBase(strokes);
    shown.current = strokes;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, width, height, visible, hasHl]);

  // drop the lasso selection when leaving the lasso tool or when its strokes disappear (undo, erase…)
  useEffect(() => { if (tool !== "lasso") { setSel(null); setPasteAt(null); } }, [tool]);
  useEffect(() => {
    if (!sel) return;
    const have = new Set(strokes.map((s) => s.id));
    const ids = sel.ids.filter((i) => have.has(i));
    if (ids.length !== sel.ids.length) {
      const box = boundsOf(strokes.filter((s) => ids.includes(s.id)));
      setSel(ids.length && box ? { ids, box } : null);
    }
  }, [strokes, sel]);

  // dashed outline of the selection on the live canvas
  useEffect(() => {
    const ctx = ctxOf(liveRef.current);
    if (!ctx || cur.current || erasing.current || lasso.current) return;
    if (drag) return; // the drag draws itself
    ctx.clearRect(0, 0, width, height);
    if (!sel) return;
    outline(ctx, sel.box);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, drag, width, height, visible]);

  useEffect(() => {
    if (!drawing) return;
    setInking(true);
    return () => setInking(false);
  }, [drawing]);

  // Palm rejection: block page scrolling for the pencil, for a resting palm,
  // and for any touch while the pencil is writing. Plain finger swipes still scroll natively.
  useEffect(() => {
    const c = liveRef.current;
    if (!c) return;
    const onTouch = (e: TouchEvent) => {
      // Tap tools (text box, sticky note) must keep the browser's own tap -> click, so the keyboard can open.
      if (!opts.current.active || opts.current.tap) return;
      if (!opts.current.penOnly) { if (e.cancelable) e.preventDefault(); return; }
      const all = Array.from(e.touches);
      const stylus = all.some((t) => (t as Touch & { touchType?: string }).touchType === "stylus");
      const palm = Array.from(e.changedTouches).some((t) => Math.max(t.radiusX || 0, t.radiusY || 0) > 32);
      const penBusy = penDown.current || performance.now() - lastPen.current < 350;
      if ((stylus || palm || penBusy) && e.cancelable) e.preventDefault();
    };
    c.addEventListener("touchstart", onTouch, { passive: false });
    c.addEventListener("touchmove", onTouch, { passive: false });
    return () => {
      c.removeEventListener("touchstart", onTouch);
      c.removeEventListener("touchmove", onTouch);
    };
  }, []);

  useEffect(() => {
    const canvases = [baseRef.current, liveRef.current, hlRef.current];
    return () => {
      cancelAnimationFrame(raf.current);
      cancelAnimationFrame(dragRaf.current);
      inkDown = false;
      // iPad Safari holds on to canvas memory until it is shrunk; after many page changes that made everything slow
      for (const c of canvases) if (c) c.width = c.height = 0;
      liveCtx.current = null;
      hlSnap.current = null;
    };
  }, []);

  const toNorm = (e: { clientX: number; clientY: number }, rect: DOMRect): InkPoint => {
    let cx = e.clientX, cy = e.clientY;
    const r = snap.current;
    if (r) { const t = (cx - r.px) * r.dx + (cy - r.py) * r.dy; cx = r.px + r.dx * t; cy = r.py + r.dy * t; }
    return { x: (cx - rect.left) / rect.width, y: (cy - rect.top) / rect.width, p: 0.5 };
  };

  /** Highlighter in progress: drawn straight onto the highlighter canvas, repainting only the area it covers. */
  const paintHl = (s: Stroke) => {
    const hl = hlRef.current, copy = hlSnap.current, hctx = ctxOf(hl);
    if (!hl || !copy || !hctx || copy.width !== hl.width || copy.height !== hl.height) return false;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const q of s.points) { if (q.x < a) a = q.x; if (q.x > c) c = q.x; if (q.y < b) b = q.y; if (q.y > d) d = q.y; }
    const m = s.width / 1000 + 3 / width;
    const k = hl.width / width;
    const x = Math.max(0, Math.floor((a - m) * width * k)), y = Math.max(0, Math.floor((b - m) * width * k));
    const x2 = Math.min(hl.width, Math.ceil((c + m) * width * k)), y2 = Math.min(hl.height, Math.ceil((d + m) * width * k));
    if (x2 <= x || y2 <= y) return true;
    hctx.save();
    hctx.setTransform(1, 0, 0, 1, 0, 0);
    hctx.clearRect(x, y, x2 - x, y2 - y);
    hctx.drawImage(copy, x, y, x2 - x, y2 - y, x, y, x2 - x, y2 - y);
    hctx.restore();
    drawStroke(hctx, s, width);
    return true;
  };

  /** Draws only what is new since the last frame. */
  const paint = () => {
    raf.current = 0;
    const ctx = getLive();
    const c = liveRef.current;
    if (!ctx || !c || !c.width) return;
    const k = c.width / width;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const e = erasing.current;
    if (e) {
      if (e.dirty) { if (e.rect) redrawArea(e.list, e.rect); else redrawBase(e.list); e.dirty = false; e.rect = null; }
      // wipe only where the eraser circle was last drawn (clearing the whole tall page each frame is slow on iPad)
      const was = cursorBox.current;
      if (was) ctx.clearRect(was.x, was.y, was.w, was.h);
      const pt = e.cursor;
      cursorBox.current = null;
      if (pt) {
        const rr = Math.max(4, eraserRadius * width) + 3;
        cursorBox.current = { x: pt.x * width - rr, y: pt.y * width - rr, w: rr * 2, h: rr * 2 };
        ctx.beginPath();
        ctx.arc(pt.x * width, pt.y * width, Math.max(4, eraserRadius * width), 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,.45)";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "rgba(82,107,121,.85)";
        ctx.stroke();
      }
      return;
    }
    const lp = lasso.current;
    if (lp) {
      // the loop only grows, so wiping the area it covers now also wipes the last frame
      let a = Infinity, b = Infinity, c2 = -Infinity, d = -Infinity;
      for (const q of lp) { if (q.x < a) a = q.x; if (q.x > c2) c2 = q.x; if (q.y < b) b = q.y; if (q.y > d) d = q.y; }
      ctx.clearRect(a * width - 6, b * width - 6, (c2 - a) * width + 12, (d - b) * width + 12);
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "rgba(82,107,121,.95)";
      ctx.fillStyle = "rgba(82,107,121,.07)";
      ctx.beginPath();
      lp.forEach((q, i) => (i ? ctx.lineTo(q.x * width, q.y * width) : ctx.moveTo(q.x * width, q.y * width)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }
    const s = cur.current;
    if (!s) return;
    if (s.tool === "highlighter" && paintHl(s)) return;
    if (s.tool === "highlighter" || s.tool === "marker" || s.tool === "pencil" || s.tool === "fountain") {
      // these are redrawn whole each frame; wipe only the area the stroke covers so far
      let a = Infinity, b = Infinity, c2 = -Infinity, d = -Infinity;
      for (const q of s.points) { if (q.x < a) a = q.x; if (q.x > c2) c2 = q.x; if (q.y < b) b = q.y; if (q.y > d) d = q.y; }
      const m = (s.width / 1000) * 2 * width + 4;
      ctx.clearRect(a * width - m, b * width - m, (c2 - a) * width + m * 2, (d - b) * width + m * 2);
      // fountain: drawn opaque, the live canvas is faded with CSS when it has opacity
      drawStroke(ctx, s, width, s.tool === "fountain" ? 1 : undefined);
      return;
    }
    const pts = s.points;
    const base = (s.width / 1000) * width;
    const op = strokeOpacity(s);
    // pens with opacity are drawn opaque here; the whole live canvas is faded with CSS instead (no dark overlaps)
    const alpha = 1;
    ctx.save();
    penStyle(ctx, s);
    ctx.globalAlpha = alpha;
    if (drawnTo.current === 0) { penDot(ctx, pts[0], base, width); drawnTo.current = 1; }
    for (let i = drawnTo.current; i < pts.length; i++) penSegment(ctx, s, i, base, width, alpha);
    drawnTo.current = Math.max(drawnTo.current, pts.length);
    ctx.restore();
  };
  const schedule = () => { if (!raf.current) raf.current = requestAnimationFrame(paint); };

  const eraseOne = (pt: InkPoint) => {
    const e = erasing.current!;
    if (eraserMode === "stroke") {
      const reachOf = (s: Stroke) => eraserRadius + s.width / 2000;
      const before = e.list.length;
      e.list = e.list.filter((s) => {
        if (!near(s, pt, reachOf(s))) return true;
        const gone = densify(s.points, 0.003).some((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < reachOf(s));
        if (gone) { const [a, b, c, d] = bbOf(s); const m = (s.width / 1000) * 2; growRect(e, a - m, b - m, c + m, d + m); }
        return !gone;
      });
      if (e.list.length !== before) { e.changed = true; e.dirty = true; }
      return;
    }
    const next: Stroke[] = [];
    let changed = false;
    for (const s of e.list) {
      const cut = cutStroke(s, pt, eraserRadius);
      if (cut === null) next.push(s);
      else {
        changed = true;
        next.push(...cut);
        const m = eraserRadius + (s.width / 1000) * 2 + 0.004;
        growRect(e, pt.x - m, pt.y - m, pt.x + m, pt.y + m);
      }
    }
    if (changed) { e.list = next; e.changed = true; e.dirty = true; }
  };

  const eraseAt = (pt: InkPoint) => {
    const e = erasing.current;
    if (!e) return;
    // Fill the gap between two pointer events so fast swipes erase continuously.
    if (e.last) {
      const d = Math.hypot(pt.x - e.last.x, pt.y - e.last.y);
      const n = Math.floor(d / (eraserRadius * 0.6));
      for (let i = 1; i <= n; i++) {
        const t = i / (n + 1);
        eraseOne({ x: e.last.x + (pt.x - e.last.x) * t, y: e.last.y + (pt.y - e.last.y) * t, p: 0 });
      }
    }
    eraseOne(pt);
    e.last = pt;
    e.cursor = pt;
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    snap.current = null;
    const pt = toNorm(e, rect);
    if (tapMode) return; // handled on click (a real tap, never a scroll)
    // Pen-only: fingers and palms never draw (they scroll, handled natively).
    if (penOnly && e.pointerType === "touch") return;
    if (cur.current || erasing.current || lasso.current) return; // already drawing with another pointer
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (e.pointerType === "pen") penDown.current = true;
    inkDown = true;
    window.getSelection()?.removeAllRanges();
    if (tool === "eraser") {
      erasing.current = { list: [...strokesRef.current], changed: false, dirty: false, last: null, cursor: null, rect: null };
      eraseAt(pt);
      schedule();
      return;
    }
    if (tool === "lasso") {
      setSel(null);
      setPasteAt(null);
      lasso.current = [pt];
      schedule();
      return;
    }
    if (isPen(tool)) {
      // Ruler: a stroke that starts at the ruler's edge runs straight along it.
      const edge = rulerEdgeNear(e.clientX, e.clientY);
      if (edge) snap.current = edge;
      const first = toNorm(e, rect);
      first.p = e.pointerType === "pen" ? (e.pressure || 0.5) : 0.5;
      cur.current = { id: uid(), tool, color, width: size, points: [first] };
      if (opacity < 0.999) cur.current.opacity = +opacity.toFixed(2);
      drawnTo.current = 0;
      const live = liveRef.current;
      if (live) live.style.opacity = (tool === "pen" || tool === "fountain") && opacity < 0.999 ? String(opacity) : "1";
      hlSnap.current = null;
      const hl = hlRef.current;
      if (tool === "highlighter" && hl && hl.width) {
        // keep a copy of the highlighter canvas, so each frame only repaints the area under the new stroke
        const copy = document.createElement("canvas");
        copy.width = hl.width;
        copy.height = hl.height;
        copy.getContext("2d")?.drawImage(hl, 0, 0);
        hlSnap.current = copy;
      }
      schedule();
    }
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!cur.current && !erasing.current && !lasso.current) return;
    if (penOnly && e.pointerType === "touch") return;
    inkMovedAt = performance.now();
    const rect = e.currentTarget.getBoundingClientRect();
    const native = e.nativeEvent as PointerEvent;
    const list = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    for (const ev of list.length ? list : [native]) {
      const pt = toNorm(ev, rect);
      if (erasing.current) { eraseAt(pt); continue; }
      if (lasso.current) { lasso.current.push(pt); continue; }
      pt.p = ev.pointerType === "pen" ? (ev.pressure || 0.5) : 0.5;
      const pts = cur.current!.points;
      const last = pts[pts.length - 1];
      if (Math.hypot(pt.x - last.x, pt.y - last.y) < 0.0006) continue;
      pts.push(pt);
    }
    schedule();
  };

  const emit = (next: Stroke[]) => {
    lastEmitted.current = next;
    shown.current = next;
    onChange(next);
  };

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tapMode) return;
    if (penOnly && e.pointerType === "touch") return;
    if (e.pointerType === "pen") { penDown.current = false; lastPen.current = performance.now(); }
    inkDown = false;
    inkMovedAt = performance.now();
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    snap.current = null;
    const live = liveRef.current;
    const er = erasing.current;
    if (er) {
      if (er.dirty) { if (er.rect) redrawArea(er.list, er.rect); else redrawBase(er.list); }
      erasing.current = null;
      cursorBox.current = null;
      if (live) getLive()?.clearRect(0, 0, live.width, live.height);
      // round the new pieces to keep storage small; untouched strokes stay the same objects (so undo can redraw just the change)
      if (er.changed) { const before = new Set(strokesRef.current); emit(er.list.map((st) => (before.has(st) ? st : { ...st, points: st.points.map(round) }))); }
      return;
    }
    const lp = lasso.current;
    if (lp) {
      lasso.current = null;
      if (live) getLive()?.clearRect(0, 0, live.width, live.height);
      let len = 0;
      for (let i = 1; i < lp.length; i++) len += Math.hypot(lp[i].x - lp[i - 1].x, lp[i].y - lp[i - 1].y);
      if (len < 0.02) { if (getClip().length) setPasteAt(lp[0]); return; } // a tap: offer to paste
      let la = Infinity, lb = Infinity, lc = -Infinity, ld = -Infinity;
      for (const q of lp) { if (q.x < la) la = q.x; if (q.x > lc) lc = q.x; if (q.y < lb) lb = q.y; if (q.y > ld) ld = q.y; }
      const picked = strokesRef.current.filter((s) => {
        const [a, b, c, d] = bbOf(s);
        if (c < la || a > lc || d < lb || b > ld) return false; // nowhere near the loop
        const pts = densify(s.points, 0.004);
        const inside = pts.filter((q) => inPoly(q, lp)).length;
        return inside >= Math.max(1, pts.length * 0.5);
      });
      const box = boundsOf(picked);
      if (picked.length && box) setSel({ ids: picked.map((s) => s.id), box });
      return;
    }
    const s = cur.current;
    cur.current = null;
    if (!s) return;
    s.points = s.points.map(round);
    // Move the finished stroke to its committed canvas without redrawing the whole page.
    if (s.tool === "highlighter") {
      if (!paintHl(s)) redrawHl([...strokesRef.current, s]);
      hlSnap.current = null;
    } else {
      const ctx = ctxOf(baseRef.current);
      if (ctx) drawStroke(ctx, s, width);
    }
    if (live) { getLive()?.clearRect(0, 0, live.width, live.height); live.style.opacity = "1"; }
    emit([...strokesRef.current, s]);
  };

  const outline = (ctx: CanvasRenderingContext2D, b: Box) => {
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(82,107,121,.9)";
    ctx.strokeRect(b.x * width, b.y * width, b.w * width, b.h * width);
    ctx.restore();
  };

  /** One frame of a selection drag: wipe where the picture was, draw it at the new spot. */
  const dragPaint = () => {
    dragRaf.current = 0;
    const live = liveRef.current, img = dragImg.current, ctx = getLive();
    if (!live || !img || !ctx) return;
    const k = live.width / width;
    const { dx, dy } = dragOff.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const was = dragDrawn.current;
    if (was) ctx.clearRect(was.x - 2, was.y - 2, was.w + 4, was.h + 4);
    const x = Math.round((img.x + dx * width) * k), y = Math.round((img.y + dy * width) * k);
    ctx.drawImage(img.c, x, y);
    dragDrawn.current = { x, y, w: img.c.width, h: img.c.height };
    const box = boxRef.current;
    if (box) box.style.transform = `translate(${dx * cssW}px, ${dy * cssW}px)`;
  };
  const endDragView = () => {
    cancelAnimationFrame(dragRaf.current);
    dragRaf.current = 0;
    dragImg.current = null;
    dragDrawn.current = null;
    if (boxRef.current) boxRef.current.style.transform = "";
    const live = liveRef.current;
    if (live) { const ctx = getLive(); ctx?.setTransform(1, 0, 0, 1, 0, 0); ctx?.clearRect(0, 0, live.width, live.height); }
    setDragging(false);
  };

  /* ---- selection actions ---- */
  const selected = () => { const ids = new Set(sel?.ids ?? []); return strokesRef.current.filter((s) => ids.has(s.id)); };
  const onBoxDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!sel) return;
    dragStart.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    dragOff.current = { dx: 0, dy: 0 };
    inkDown = true;
    const ids = new Set(sel.ids);
    const picked = strokesRef.current.filter((s) => ids.has(s.id));
    // draw the selection once into its own small picture
    const live = liveRef.current;
    if (live && live.width) {
      const k = live.width / width;
      const m = Math.max(4, ...picked.map((s) => (s.width / 1000) * 2 * width + 4));
      const x0 = sel.box.x * width - m, y0 = sel.box.y * width - m;
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.ceil((sel.box.w * width + m * 2) * k));
      c.height = Math.max(1, Math.ceil((sel.box.h * width + m * 2) * k));
      const g = c.getContext("2d");
      if (g) {
        g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
        for (const s of picked) drawStroke(g, s, width);
        outline(g, sel.box);
        dragImg.current = { c, x: x0, y: y0 };
      }
    }
    setDragging(true);
    // take the selection off the page by redrawing only its area
    redrawDiff(strokesRef.current, strokesRef.current.filter((s) => !ids.has(s.id)));
    const ctx = getLive();
    if (live && ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, live.width, live.height); }
    dragPaint();
  };
  const onBoxMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStart.current;
    if (!st || st.id !== e.pointerId) return;
    dragOff.current = { dx: (e.clientX - st.x) / width, dy: (e.clientY - st.y) / width };
    inkMovedAt = performance.now();
    if (!dragRaf.current) dragRaf.current = requestAnimationFrame(dragPaint);
  };
  const onBoxUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStart.current;
    if (!st || st.id !== e.pointerId || !sel) return;
    dragStart.current = null;
    const dx = (e.clientX - st.x) / width, dy = (e.clientY - st.y) / width;
    inkDown = false;
    inkMovedAt = performance.now();
    endDragView();
    const ids = new Set(sel.ids);
    const without = strokesRef.current.filter((s) => !ids.has(s.id));
    if (Math.hypot(dx, dy) * width < 2) { redrawDiff(without, strokesRef.current); return; }
    const next = strokesRef.current.map((s) => (ids.has(s.id) ? shift(s, dx, dy) : s));
    redrawDiff(without, next);
    setSel({ ids: sel.ids, box: { ...sel.box, x: sel.box.x + dx, y: sel.box.y + dy } });
    emit(next);
  };
  const doDelete = () => {
    const ids = new Set(sel?.ids ?? []);
    const next = strokesRef.current.filter((s) => !ids.has(s.id));
    setSel(null);
    redrawDiff(strokesRef.current, next);
    emit(next);
  };
  const doCopy = () => setClip(selected().map((s) => ({ ...s, points: s.points.map((q) => ({ ...q })) })));
  const doCut = () => { doCopy(); doDelete(); };
  const doDuplicate = () => {
    const copies = selected().map((s) => shift(s, 0.025, 0.025, true));
    const next = [...strokesRef.current, ...copies];
    redrawDiff(strokesRef.current, next);
    const box = boundsOf(copies);
    setSel(box ? { ids: copies.map((s) => s.id), box } : null);
    emit(next);
  };
  const doPaste = () => {
    const src = getClip();
    const b = boundsOf(src);
    if (!pasteAt || !b) return;
    const dx = pasteAt.x - (b.x + b.w / 2), dy = pasteAt.y - (b.y + b.h / 2);
    const copies = src.map((s) => shift(s, dx, dy, true));
    const next = [...strokesRef.current, ...copies];
    redrawDiff(strokesRef.current, next);
    const box = boundsOf(copies);
    setPasteAt(null);
    setSel(box ? { ids: copies.map((s) => s.id), box } : null);
    emit(next);
  };

  const style: React.CSSProperties = {
    position: "absolute", inset: 0, width: "100%", height: "100%",
    // Pen-only: let fingers scroll natively (smooth, like a normal page); the pencil is stopped in onTouch.
    touchAction: !active ? "auto" : tapMode ? "manipulation" : penOnly ? "pan-x pan-y" : "none",
    pointerEvents: active ? "auto" : "none",
    cursor: tool === "text" ? "text" : tapMode ? "copy" : tool === "eraser" ? "cell" : tool === "none" ? "default" : "crosshair",
    WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none",
  } as React.CSSProperties;

  const u = cssW / width; // on-screen px -> layout px
  const menuTop = sel ? Math.max(4, sel.box.y * cssW - 50 * u) : 0;
  const menuLeft = sel ? Math.min(Math.max(4, sel.box.x * cssW), cssW - 300 * u) : 0;
  const menuStyle = { transform: `scale(${u})`, transformOrigin: "0 0" };

  return (
    <>
      <canvas ref={hlRef} className="ink-hl" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 3, mixBlendMode: "multiply", display: hasHl ? undefined : "none" }} />
      <div ref={wrapRef} className="ink" style={{ position: "absolute", inset: 0, pointerEvents: active ? "auto" : "none", zIndex: 5 }}>
        <canvas ref={baseRef} style={{ ...style, pointerEvents: "none" }} />
        <canvas
          ref={liveRef}
          style={style}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onClick={(e) => {
            // Text box / sticky note: placed exactly where the page was tapped or clicked.
            // Runs inside the tap itself so iPad lets the new box take focus and open the keyboard.
            if (!tapMode || !onTap) return;
            snap.current = null;
            const pt = toNorm(e, e.currentTarget.getBoundingClientRect());
            onTap(pt.x, pt.y);
          }}
          onContextMenu={(e) => e.preventDefault()}
        />
        {sel && tool === "lasso" && (
          <>
            <div
              ref={boxRef}
              aria-label="Kéo để di chuyển vùng đã chọn"
              style={{
                position: "absolute", left: sel.box.x * cssW, top: sel.box.y * cssW,
                width: sel.box.w * cssW, height: sel.box.h * cssW, touchAction: "none", cursor: "move", zIndex: 2,
              }}
              onPointerDown={onBoxDown} onPointerMove={onBoxMove} onPointerUp={onBoxUp} onPointerCancel={onBoxUp}
            />
            {!drag && (
              <div className="lasso-menu" style={{ left: menuLeft, top: menuTop, ...menuStyle }} onPointerDown={(e) => e.stopPropagation()}>
                <button onClick={doDuplicate}><CopyPlus size={15} /> Nhân bản</button>
                <button onClick={doCopy}><Copy size={15} /> Sao chép</button>
                <button onClick={doCut}><Scissors size={15} /> Cắt</button>
                <button onClick={doDelete}><Trash2 size={15} /> Xóa</button>
              </div>
            )}
          </>
        )}
        {pasteAt && tool === "lasso" && clip.length > 0 && (
          <div className="lasso-menu" style={{ left: Math.min(pasteAt.x * cssW, cssW - 140 * u), top: Math.max(4, pasteAt.y * cssW - 50 * u), ...menuStyle }} onPointerDown={(e) => e.stopPropagation()}>
            <button onClick={doPaste}><ClipboardPaste size={15} /> Dán</button>
            <button onClick={() => setPasteAt(null)}>Hủy</button>
          </div>
        )}
      </div>
    </>
  );
}
