"use client";
import type { MindNode } from "@/lib/types";

interface Laid { node: MindNode; x: number; y: number; w: number; depth: number; children: Laid[] }

const COL = 230;
const ROW = 46;
const COLORS = ["#805b45", "#526b79", "#6f7d63", "#a35d44", "#8a6a2f", "#7a6a90", "#5f7a88"];

function measure(label: string, depth: number) {
  const size = depth === 0 ? 15 : depth === 1 ? 13.5 : 12.5;
  return Math.min(210, Math.max(70, label.length * size * 0.56 + 26));
}

/** Simple left-to-right tree layout rendered as SVG (scrollable on iPad). */
export default function MindMap({ root }: { root: MindNode }) {
  let cursor = 0;
  const lay = (n: MindNode, depth: number): Laid => {
    const kids = (n.children ?? []).map((c) => lay(c, depth + 1));
    let y: number;
    if (!kids.length) { y = cursor * ROW + ROW / 2; cursor++; }
    else y = (kids[0].y + kids[kids.length - 1].y) / 2;
    return { node: n, x: depth * COL + 16, y, w: measure(n.label, depth), depth, children: kids };
  };
  const tree = lay(root, 0);
  const height = Math.max(cursor * ROW + 20, 120);
  let maxDepth = 0;
  const walk = (l: Laid) => { maxDepth = Math.max(maxDepth, l.depth); l.children.forEach(walk); };
  walk(tree);
  const width = (maxDepth + 1) * COL + 40;

  const els: React.ReactNode[] = [];
  const draw = (l: Laid, color: string) => {
    l.children.forEach((c, i) => {
      const col = l.depth === 0 ? COLORS[i % COLORS.length] : color;
      const x1 = l.x + l.w, y1 = l.y, x2 = c.x, y2 = c.y;
      els.push(<path key={`e${x2}-${y2}`} d={`M${x1},${y1} C${x1 + 40},${y1} ${x2 - 40},${y2} ${x2},${y2}`} stroke={col} strokeOpacity={0.55} strokeWidth={l.depth === 0 ? 2.2 : 1.5} fill="none" />);
      draw(c, col);
    });
    const isRoot = l.depth === 0;
    els.push(
      <g key={`n${l.x}-${l.y}`}>
        <title>{l.node.note || l.node.label}</title>
        <rect x={l.x} y={l.y - 16} width={l.w} height={32} rx={isRoot ? 16 : 9}
          fill={isRoot ? "#4b3028" : l.depth === 1 ? "#fbf8f2" : "#f4eee4"} stroke={isRoot ? "#4b3028" : color} strokeOpacity={l.depth === 1 ? 0.9 : 0.4} strokeWidth={l.depth === 1 ? 1.5 : 1} />
        <text x={l.x + l.w / 2} y={l.y + 4.5} textAnchor="middle" fontFamily="var(--font-ui)" fontSize={isRoot ? 15 : l.depth === 1 ? 13.5 : 12.5} fontWeight={l.depth <= 1 ? 600 : 400} fill={isRoot ? "#f4eee4" : "#3a2620"}>
          {l.node.label.length > 34 ? l.node.label.slice(0, 33) + "…" : l.node.label}
        </text>
      </g>,
    );
  };
  draw(tree, COLORS[0]);
  return (
    <div className="mindmap-wrap">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Sơ đồ tư duy: ${root.label}`}>{els}</svg>
    </div>
  );
}

export function mindmapToMarkdown(n: MindNode, depth = 0): string {
  const line = `${"  ".repeat(depth)}- **${n.label}**${n.note ? ` — ${n.note}` : ""}`;
  return [line, ...(n.children ?? []).map((c) => mindmapToMarkdown(c, depth + 1))].join("\n");
}
