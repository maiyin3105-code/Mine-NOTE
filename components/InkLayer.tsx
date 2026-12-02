"use client";
import { useEffect, useRef } from "react";
import type { InkPoint, Stroke } from "@/lib/types";
import { uid } from "@/lib/db";

export type InkTool = "none" | "pen" | "highlighter" | "eraser";

interface Props {
  width: number; // displayed CSS px
  height: number;
  strokes: Stroke[];
  tool: InkTool;
  color: string;
  size: number; // in "per-mille" of page width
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

/** Cuts away the parts of a stroke inside the eraser circle; returns the remaining pieces. */
function cutStroke(s: Stroke, c: InkPoint, r: number): Stroke[] | null {
  const reach = r + s.width / 2000;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const q of s.points) { if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x; if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y; }
  if (c.x < minX - reach || c.x > maxX + reach || c.y < minY - reach || c.y > maxY + reach) return null; // not touched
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

const MAX_AREA = 12_000_000; // keep under iPad Safari canvas limits

function canvasScale(w: number, h: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  return Math.min(dpr, Math.sqrt(MAX_AREA / Math.max(1, w * h)));
}

/** Draws pen segment i (from point i-1 to point i) with a smooth curve. */
function penSegment(ctx: CanvasRenderingContext2D, pts: InkPoint[], i: number, base: number, W: number) {
  const a = pts[i - 1], b = pts[i];
  const p = (a.p + b.p) / 2;
  ctx.lineWidth = Math.max(0.6, base * (0.45 + p * 0.95));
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

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, W: number) {
  const pts = s.points;
  if (!pts.length) return;
  const base = (s.width / 1000) * W;
  ctx.save();
  penStyle(ctx, s);
  if (s.tool === "highlighter") {
    ctx.globalAlpha = 0.32;
    ctx.globalCompositeOperation = "multiply";
    ctx.lineCap = "butt";
    ctx.lineWidth = base;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * W, pts[0].y * W);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * W, pts[i].y * W);
    ctx.stroke();
  } else {
    if (pts.length === 1) penDot(ctx, pts[0], base, W);
    for (let i = 1; i < pts.length; i++) penSegment(ctx, pts, i, base, W);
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

export default function InkLayer({ width, height, strokes, tool, color, size, penOnly, onChange, onTap, tapMode, eraserRadius = 0.016, eraserMode = "partial", visible = true }: Props) {
  const baseRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const liveCtx = useRef<CanvasRenderingContext2D | null>(null);
  const cur = useRef<Stroke | null>(null);
  const drawnTo = useRef(0); // pen: segments already drawn on the live canvas
  const raf = useRef(0);
  const erasing = useRef<{ list: Stroke[]; changed: boolean; dirty: boolean; last: InkPoint | null; cursor: InkPoint | null } | null>(null);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const lastEmitted = useRef<Stroke[] | null>(null);
  const sized = useRef("");
  const penDown = useRef(false);
  const lastPen = useRef(0);
  const opts = useRef({ penOnly, active: false });

  const active = tool !== "none" || !!tapMode;
  const drawing = tool !== "none" && !tapMode;
  opts.current = { penOnly, active };

  const getLive = () => {
    const c = liveRef.current;
    if (!c) return null;
    if (!liveCtx.current) liveCtx.current = c.getContext("2d", { desynchronized: true }) as CanvasRenderingContext2D;
    return liveCtx.current;
  };

  const redrawBase = (list: Stroke[]) => {
    const c = baseRef.current;
    if (!c || !c.width) return;
    const k = c.width / width;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const s of list) if (s.tool === "highlighter") drawStroke(ctx, s, width);
    for (const s of list) if (s.tool !== "highlighter") drawStroke(ctx, s, width);
  };

  // size canvases + redraw committed strokes (skipped when we just drew the new stroke ourselves)
  useEffect(() => {
    const c = baseRef.current, live = liveRef.current;
    if (!c || !live) return;
    if (!visible || width < 1 || height < 1) {
      c.width = c.height = live.width = live.height = 0;
      sized.current = "";
      return;
    }
    const k = canvasScale(width, height);
    const key = `${Math.round(width * k)}x${Math.round(height * k)}`;
    if (key !== sized.current) {
      c.width = live.width = Math.round(width * k);
      c.height = live.height = Math.round(height * k);
      sized.current = key;
    } else if (strokes === lastEmitted.current) {
      return; // already on screen
    }
    redrawBase(strokes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, width, height, visible]);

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
      if (!opts.current.active) return;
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

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const toNorm = (e: { clientX: number; clientY: number }, rect: DOMRect): InkPoint => ({
    x: (e.clientX - rect.left) / rect.width,
    y: (e.clientY - rect.top) / rect.width,
    p: 0.5,
  });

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
      if (e.dirty) { redrawBase(e.list); e.dirty = false; }
      ctx.clearRect(0, 0, width, height);
      const pt = e.cursor;
      if (pt) {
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
    const s = cur.current;
    if (!s) return;
    if (s.tool === "highlighter") {
      ctx.clearRect(0, 0, width, height);
      drawStroke(ctx, s, width);
      return;
    }
    const pts = s.points;
    const base = (s.width / 1000) * width;
    ctx.save();
    penStyle(ctx, s);
    if (drawnTo.current === 0) { penDot(ctx, pts[0], base, width); drawnTo.current = 1; }
    for (let i = drawnTo.current; i < pts.length; i++) penSegment(ctx, pts, i, base, width);
    drawnTo.current = Math.max(drawnTo.current, pts.length);
    ctx.restore();
  };
  const schedule = () => { if (!raf.current) raf.current = requestAnimationFrame(paint); };

  const eraseOne = (pt: InkPoint) => {
    const e = erasing.current!;
    if (eraserMode === "stroke") {
      const reachOf = (s: Stroke) => eraserRadius + s.width / 2000;
      const before = e.list.length;
      e.list = e.list.filter((s) => !densify(s.points, 0.003).some((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < reachOf(s)));
      if (e.list.length !== before) { e.changed = true; e.dirty = true; }
      return;
    }
    const next: Stroke[] = [];
    let changed = false;
    for (const s of e.list) {
      const cut = cutStroke(s, pt, eraserRadius);
      if (cut === null) next.push(s);
      else { changed = true; next.push(...cut); }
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
    const pt = toNorm(e, rect);
    if (tapMode && onTap) { onTap(pt.x, pt.y); return; }
    // Pen-only: fingers and palms never draw (they scroll, handled natively).
    if (penOnly && e.pointerType === "touch") return;
    if (cur.current || erasing.current) return; // already drawing with another pointer
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (e.pointerType === "pen") penDown.current = true;
    window.getSelection()?.removeAllRanges();
    if (tool === "eraser") {
      erasing.current = { list: [...strokesRef.current], changed: false, dirty: false, last: null, cursor: null };
      eraseAt(pt);
      schedule();
      return;
    }
    if (tool === "pen" || tool === "highlighter") {
      pt.p = e.pointerType === "pen" ? (e.pressure || 0.5) : 0.5;
      cur.current = { id: uid(), tool, color, width: size, points: [pt] };
      drawnTo.current = 0;
      schedule();
    }
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!cur.current && !erasing.current) return;
    if (penOnly && e.pointerType === "touch") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const native = e.nativeEvent as PointerEvent;
    const list = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    for (const ev of list.length ? list : [native]) {
      const pt = toNorm(ev, rect);
      if (erasing.current) { eraseAt(pt); continue; }
      pt.p = ev.pointerType === "pen" ? (ev.pressure || 0.5) : 0.5;
      const pts = cur.current!.points;
      const last = pts[pts.length - 1];
      if (Math.hypot(pt.x - last.x, pt.y - last.y) < 0.0006) continue;
      pts.push(pt);
    }
    schedule();
  };

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (penOnly && e.pointerType === "touch") return;
    if (e.pointerType === "pen") { penDown.current = false; lastPen.current = performance.now(); }
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    const er = erasing.current;
    if (er) {
      if (er.dirty) redrawBase(er.list);
      erasing.current = null;
      const live = liveRef.current;
      if (live) getLive()?.clearRect(0, 0, live.width, live.height);
      if (er.changed) {
        const next = er.list.map((st) => ({ ...st, points: st.points.map(round) })); // round to keep storage small
        lastEmitted.current = next;
        onChange(next);
      }
      return;
    }
    const s = cur.current;
    cur.current = null;
    if (!s) return;
    s.points = s.points.map(round);
    // Move the finished stroke to the base canvas without redrawing the whole page.
    const c = baseRef.current;
    if (c && c.width) {
      const k = c.width / width;
      const ctx = c.getContext("2d")!;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      drawStroke(ctx, s, width);
    }
    const live = liveRef.current;
    if (live) getLive()?.clearRect(0, 0, live.width, live.height);
    const next = [...strokesRef.current, s];
    lastEmitted.current = next;
    onChange(next);
  };

  const style: React.CSSProperties = {
    position: "absolute", inset: 0, width: "100%", height: "100%",
    // Pen-only: let fingers scroll natively (smooth, like a normal page); the pencil is stopped in onTouch.
    touchAction: !active ? "auto" : tapMode ? "manipulation" : penOnly ? "pan-x pan-y" : "none",
    pointerEvents: active ? "auto" : "none",
    cursor: tapMode ? "copy" : tool === "eraser" ? "cell" : tool === "none" ? "default" : "crosshair",
    WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none",
  } as React.CSSProperties;

  return (
    <div className="ink" style={{ position: "absolute", inset: 0, pointerEvents: active ? "auto" : "none", zIndex: 5 }}>
      <canvas ref={baseRef} style={{ ...style, pointerEvents: "none" }} />
      <canvas
        ref={liveRef}
        style={style}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}
