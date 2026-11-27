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
  /** Element to scroll when a finger drags while pen-only mode is on. */
  scrollEl?: () => HTMLElement | null;
  /** Called for a tap in "none" mode, with normalised coordinates (used for sticky notes). */
  onTap?: (x: number, y: number) => void;
  tapMode?: boolean;
  /** Eraser radius, relative to page width (default 0.012). */
  eraserRadius?: number;
  /** "partial": erase only where the eraser passes (like a real eraser). "stroke": remove whole strokes. */
  eraserMode?: "partial" | "stroke";
}

export const ERASER_SIZES = [{ label: "Nhỏ", r: 0.006 }, { label: "Vừa", r: 0.012 }, { label: "To", r: 0.026 }];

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

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, W: number) {
  const pts = s.points;
  if (!pts.length) return;
  const base = (s.width / 1000) * W;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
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
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x * W, pts[0].y * W, base * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 1; i < pts.length; i++) {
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
  }
  ctx.restore();
}

export default function InkLayer({ width, height, strokes, tool, color, size, penOnly, onChange, scrollEl, onTap, tapMode, eraserRadius = 0.012, eraserMode = "partial" }: Props) {
  const baseRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const cur = useRef<Stroke | null>(null);
  const erasing = useRef<{ list: Stroke[]; changed: boolean; last: InkPoint | null } | null>(null);
  const fingerScroll = useRef<{ x: number; y: number; id: number } | null>(null);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;

  // redraw committed strokes
  useEffect(() => {
    const c = baseRef.current;
    if (!c || width < 1 || height < 1) return;
    const k = canvasScale(width, height);
    c.width = Math.round(width * k);
    c.height = Math.round(height * k);
    const live = liveRef.current!;
    live.width = c.width;
    live.height = c.height;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const hl = strokes.filter((s) => s.tool === "highlighter");
    const pens = strokes.filter((s) => s.tool !== "highlighter");
    for (const s of hl) drawStroke(ctx, s, width);
    for (const s of pens) drawStroke(ctx, s, width);
  }, [strokes, width, height]);

  const toNorm = (e: { clientX: number; clientY: number }, rect: DOMRect): InkPoint => ({
    x: (e.clientX - rect.left) / rect.width,
    y: (e.clientY - rect.top) / rect.width,
    p: 0.5,
  });

  const drawLive = () => {
    const c = liveRef.current;
    if (!c || !cur.current) return;
    const k = c.width / width;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, width, height);
    drawStroke(ctx, cur.current, width);
  };

  const redrawBase = (list: Stroke[]) => {
    const c = baseRef.current!;
    const k = c.width / width;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const s of list.filter((s) => s.tool === "highlighter")) drawStroke(ctx, s, width);
    for (const s of list.filter((s) => s.tool !== "highlighter")) drawStroke(ctx, s, width);
  };

  /** Shows the eraser as a soft circle so you can see what will be erased. */
  const drawEraserCursor = (pt: InkPoint | null) => {
    const c = liveRef.current;
    if (!c) return;
    const k = c.width / width;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!pt) return;
    ctx.beginPath();
    ctx.arc(pt.x * width, pt.y * width, Math.max(4, eraserRadius * width), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,.45)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(82,107,121,.85)";
    ctx.stroke();
  };

  const eraseOne = (pt: InkPoint) => {
    const e = erasing.current!;
    if (eraserMode === "stroke") {
      const reachOf = (s: Stroke) => eraserRadius + s.width / 2000;
      const before = e.list.length;
      e.list = e.list.filter((s) => !densify(s.points, 0.003).some((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < reachOf(s)));
      if (e.list.length !== before) e.changed = true;
      return;
    }
    const next: Stroke[] = [];
    let changed = false;
    for (const s of e.list) {
      const cut = cutStroke(s, pt, eraserRadius);
      if (cut === null) next.push(s);
      else { changed = true; next.push(...cut); }
    }
    if (changed) { e.list = next; e.changed = true; }
  };

  const eraseAt = (pt: InkPoint) => {
    const e = erasing.current;
    if (!e) return;
    const before = e.list;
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
    if (e.list !== before) redrawBase(e.list);
    drawEraserCursor(pt);
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (penOnly && e.pointerType === "touch") {
      fingerScroll.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const pt = toNorm(e, rect);
    if (tapMode && onTap) { onTap(pt.x, pt.y); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    if (tool === "eraser") {
      erasing.current = { list: [...strokesRef.current], changed: false, last: null };
      eraseAt(pt);
      return;
    }
    if (tool === "pen" || tool === "highlighter") {
      pt.p = e.pointerType === "pen" ? (e.pressure || 0.5) : 0.5;
      cur.current = { id: uid(), tool, color, width: size, points: [pt] };
      drawLive();
    }
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (fingerScroll.current && e.pointerId === fingerScroll.current.id) {
      const el = scrollEl?.();
      if (el) el.scrollBy(fingerScroll.current.x - e.clientX, fingerScroll.current.y - e.clientY);
      fingerScroll.current = { ...fingerScroll.current, x: e.clientX, y: e.clientY };
      return;
    }
    if (!cur.current && !erasing.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const native = e.nativeEvent as PointerEvent;
    const events = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [native];
    for (const ev of events.length ? events : [native]) {
      const pt = toNorm(ev, rect);
      if (erasing.current) { eraseAt(pt); continue; }
      pt.p = ev.pointerType === "pen" ? (ev.pressure || 0.5) : 0.5;
      const last = cur.current!.points[cur.current!.points.length - 1];
      if (Math.hypot(pt.x - last.x, pt.y - last.y) < 0.0008) continue;
      cur.current!.points.push(pt);
    }
    if (cur.current) drawLive();
  };

  const onUp = () => {
    fingerScroll.current = null;
    if (erasing.current) {
      if (erasing.current.changed) {
        // round to keep storage small
        onChange(erasing.current.list.map((st) => ({ ...st, points: st.points.map((p) => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4), p: +p.p.toFixed(2) })) })));
      }
      erasing.current = null;
      drawEraserCursor(null);
      return;
    }
    const s = cur.current;
    cur.current = null;
    const c = liveRef.current;
    if (c) c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    if (s) {
      // round to keep storage small
      s.points = s.points.map((p) => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4), p: +p.p.toFixed(2) }));
      onChange([...strokesRef.current, s]);
    }
  };

  const active = tool !== "none" || !!tapMode;
  const style: React.CSSProperties = {
    position: "absolute", inset: 0, width: "100%", height: "100%",
    touchAction: active ? "none" : "auto",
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
