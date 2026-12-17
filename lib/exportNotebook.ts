"use client";
// Builds a stand-alone HTML file of a notebook: every page is drawn like it looks in the app —
// paper lines, typed text, Cornell fields, pictures, tables, text boxes, sticky notes and handwriting.
import type { Notebook, NotebookPage, TemplateKind } from "./types";
import { drawStroke } from "@/components/InkLayer";
import { STICKY_W, STICKY_H } from "@/components/StickyLayer";
import { PAPER_W } from "./notebooks";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attr = (t: string) => esc(t).replace(/'/g, "&#39;");
/** Colours come from the user's own data; keep only characters a CSS colour can have. */
const col = (c: string | undefined, fb: string) => (c && /^[#a-zA-Z0-9(),.%\s-]+$/.test(c) ? c : fb);

/** Pages keep the name "Trang N" they got when they were made; show their real place instead. */
export const isAutoTitle = (t: string) => /^Trang \d+$/.test(t.trim());
export const pageLabel = (p: { title: string }, i: number) => (isAutoTitle(p.title) ? `Trang ${i + 1}` : p.title);

/** True when the page has nothing on it at all. */
export function pageIsEmpty(p: NotebookPage) {
  return !p.text?.trim() && !p.strokes.length && !(p.boxes ?? []).some((b) => b.text.trim()) && !(p.notes ?? []).length
    && !(p.images ?? []).length && !(p.tables ?? []).length && !p.cornellCue?.trim() && !p.cornellSummary?.trim()
    && !/<img\b/i.test(typeof p.content === "string" ? p.content : JSON.stringify(p.content ?? ""));
}

/* ---------- fonts: same families as in the app (next/font names → Google Fonts) ---------- */
function liveFamily(varName: string, fallback: string, wanted: Set<string>) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  if (!v) return fallback;
  const out: string[] = [];
  for (const raw of v.split(",")) {
    const f = raw.trim();
    const m = /^['"]?__(.+?)_(Fallback_)?[0-9a-f]{5,}['"]?$/.exec(f);
    if (m) {
      if (m[2]) continue;
      const name = m[1].replace(/_/g, " ");
      wanted.add(name);
      out.push(`"${name}"`);
    } else if (f && !/[;{}<>]/.test(f)) {
      out.push(f);
      const q = /^["'](.+)["']$/.exec(f);
      if (q) wanted.add(q[1]);
    }
  }
  return out.length ? out.join(", ") : fallback;
}

/* ---------- paper ---------- */
function paperCss(kind: TemplateKind, gap: number) {
  const line = "rgba(128, 91, 69, 0.18)";
  if (kind === "lined" || kind === "cornell" || kind === "study") {
    const drop = Math.max(1, Math.round(gap / 2 - 8));
    return `top:56px;background-image:linear-gradient(to bottom, transparent 0 ${gap - 1}px, ${line} ${gap - 1}px ${gap}px);background-size:100% ${gap}px;background-position:0 ${-drop}px;background-repeat:repeat-y`;
  }
  if (kind === "dotted") return `background-image:radial-gradient(circle, rgba(128,91,69,.32) 1.1px, transparent 1.3px);background-size:${gap}px ${gap}px;background-position:${gap / 2}px ${gap / 2}px`;
  if (kind === "grid") return `background-image:linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px);background-size:${gap}px ${gap}px`;
  return "";
}

/* ---------- handwriting → picture ---------- */
function inkImages(p: NotebookPage, H: number) {
  if (!p.strokes.length) return "";
  // keep the picture under the size iPad Safari allows for one canvas
  const s = Math.min(2, Math.sqrt(12_000_000 / (PAPER_W * H)));
  const make = (hl: boolean) => {
    const list = p.strokes.filter((st) => (st.tool === "highlighter") === hl);
    if (!list.length) return "";
    const c = document.createElement("canvas");
    c.width = Math.ceil(PAPER_W * s);
    c.height = Math.ceil(H * s);
    const ctx = c.getContext("2d");
    if (!ctx) return "";
    ctx.setTransform(s, 0, 0, s, 0, 0);
    for (const st of list) drawStroke(ctx, st, PAPER_W);
    const url = c.toDataURL("image/png");
    c.width = c.height = 1;
    return `<img class="ink${hl ? " hl" : ""}" style="height:${H}px" src="${url}" alt="">`;
  };
  return make(true) + make(false);
}

function pageHeight(p: NotebookPage) {
  let b = p.height || 1131;
  for (const st of p.strokes) for (const q of st.points) b = Math.max(b, q.y * PAPER_W + (st.width / 1000) * PAPER_W + 24);
  for (const im of p.images ?? []) b = Math.max(b, (im.y + im.w * im.ar) * PAPER_W + 40);
  for (const t of p.tables ?? []) b = Math.max(b, t.y * PAPER_W + t.rows.length * 30 + 40);
  for (const n of p.notes ?? []) b = Math.max(b, (n.y + (n.h ?? STICKY_H)) * PAPER_W + 30);
  for (const x of p.boxes ?? []) b = Math.max(b, x.y * PAPER_W + 80);
  return Math.ceil(b);
}

function pageSheet(p: NotebookPage, i: number, html: string, gap: number) {
  const H = pageHeight(p);
  const t = p.template;
  const parts: string[] = [];
  parts.push(`<div class="tpl"><div style="position:absolute;inset:0;${paperCss(t, gap)}"></div>`);
  if (t === "study") parts.push(`<div style="position:absolute;top:0;bottom:0;left:48px;width:1px;background:rgba(163,93,68,.25)"></div>`);
  if (t === "cornell") parts.push(`<div style="position:absolute;top:0;bottom:170px;left:230px;width:1.5px;background:rgba(128,91,69,.35)"></div><div style="position:absolute;left:0;right:0;bottom:170px;height:1.5px;background:rgba(128,91,69,.35)"></div><div style="position:absolute;left:0;right:0;bottom:0;height:169px;background:#fffdf8"></div><span class="cornell-h" style="left:24px;top:24px">Gợi ý · Cues</span><span class="cornell-h" style="left:254px;top:24px">Ghi chép · Notes</span><span class="cornell-h" style="left:32px;bottom:140px">Tóm tắt · Summary</span>`);
  parts.push(`</div>`);
  if (t === "cornell") {
    parts.push(`<div class="cornell-cue"><div>${esc(p.cornellCue ?? "")}</div></div><div class="cornell-sum"><div>${esc(p.cornellSummary ?? "")}</div></div>`);
  }
  const minText = (p.height || 1131) - (t === "cornell" ? 190 : 0);
  parts.push(`<div class="nb-text" style="min-height:${minText}px${t === "study" ? ";padding-left:76px" : ""}"><div class="nb-editor">${html}</div></div>`);
  // pictures and tables
  const objs: string[] = [];
  for (const im of p.images ?? []) {
    if (!/^(data:image\/|https?:\/\/|blob:)/.test(im.src)) continue;
    const w = im.w * PAPER_W;
    objs.push(`<div class="obj" style="left:${im.x * PAPER_W}px;top:${im.y * PAPER_W}px;width:${w}px;height:${w * im.ar}px"><img src="${attr(im.src)}" alt=""></div>`);
  }
  for (const tb of p.tables ?? []) {
    const cols = Math.max(1, ...tb.rows.map((r) => r.length));
    const rows = tb.rows.map((r, ri) => `<tr${tb.header && ri === 0 ? ' class="head"' : ""}>${Array.from({ length: cols }, (_, c) => `<td><div class="cell">${esc(r[c] ?? "")}</div></td>`).join("")}</tr>`).join("");
    objs.push(`<div class="obj" style="left:${tb.x * PAPER_W}px;top:${tb.y * PAPER_W}px;width:${Math.max(0.15, tb.w) * PAPER_W}px"><table class="free-table" style="color:${col(tb.color, "#2f201b")};--acc:${col(tb.accent, "#c5a66d")}"><tbody>${rows}</tbody></table></div>`);
  }
  if (objs.length) parts.push(`<div class="layer">${objs.join("")}</div>`);
  parts.push(inkImages(p, H));
  for (const n of p.notes ?? []) {
    parts.push(`<div class="paper-note" style="left:${n.x * PAPER_W}px;top:${n.y * PAPER_W}px;width:${Math.max(0.1, n.w ?? STICKY_W) * PAPER_W}px;height:${Math.max(0.08, n.h ?? STICKY_H) * PAPER_W}px;--note:${col(n.color, "#f7dd72")}"><div>${esc(n.text)}</div></div>`);
  }
  for (const b of p.boxes ?? []) {
    if (!b.text.trim()) continue;
    parts.push(`<div class="tb-box" style="left:${b.x * PAPER_W}px;top:${b.y * PAPER_W}px;width:${Math.max(0.08, b.w) * PAPER_W}px;font-size:${b.size}px;color:${col(b.color, "#2f201b")}${b.bg ? `;background:${col(b.bg, "transparent")}` : ""}${b.bold ? ";font-weight:700" : ""}">${esc(b.text)}</div>`);
  }
  return `<section class="sheet"><div class="cap"><span>Trang ${i + 1}</span>${isAutoTitle(p.title) ? "" : ` · ${esc(p.title)}`}</div><div class="nb-paper${t === "cornell" ? " cornell" : ""}" style="min-height:${H}px">${parts.join("")}</div></section>`;
}

/** Makes the whole notebook as one HTML file and downloads it. Pages come in the same order as the page list. */
export async function exportNotebook(nb: Notebook, pages: NotebookPage[], lineGap: number, pageHtml: (p: NotebookPage) => string) {
  const wanted = new Set<string>();
  const fRead = liveFamily("--font-read", `"Source Serif 4", Georgia, serif`, wanted);
  const fDisplay = liveFamily("--font-display", `"Cormorant Garamond", Georgia, serif`, wanted);
  const fUi = liveFamily("--font-ui", `Inter, -apple-system, system-ui, sans-serif`, wanted);
  ["Source Serif 4", "Cormorant Garamond", "Inter"].forEach((f) => wanted.add(f));
  const fontLinks = [...wanted]
    .filter((f) => /^[A-Za-z0-9 ]+$/.test(f) && !/^(Georgia|Arial|Helvetica|system ui|serif|sans serif)$/i.test(f))
    .map((f) => `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${f.replace(/ /g, "+")}:wght@400;700&amp;display=swap">`)
    .join("");

  const sheets: string[] = [];
  let skipped = 0;
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    if (pageIsEmpty(p)) { skipped++; continue; }
    let html = "";
    try { html = pageHtml(p); } catch { html = `<p>${esc(p.text ?? "")}</p>`; }
    sheets.push(pageSheet(p, i, html, lineGap));
    await new Promise((r) => setTimeout(r, 0)); // let the screen breathe between pages
  }

  const css = `
:root{--font-read:${fRead};--font-display:${fDisplay};--font-ui:${fUi};--line-gap:${lineGap}px;--bg-soft:#ece6dc}
*{box-sizing:border-box}
body{margin:0;padding:28px 0 60px;background:#ece6dc;color:#3a2620;font-family:var(--font-ui);-webkit-text-size-adjust:100%}
.book{width:800px;margin:0 auto}
.book>h1{font-family:var(--font-display);font-size:34px;margin:0 0 4px}
.book>.meta{font-size:13px;color:#8a7262;margin:0 0 22px}
.sheet{margin:0 0 34px}
.cap{font-size:13px;color:#8a7262;margin:0 0 8px;letter-spacing:.02em}
.cap span{font-weight:700;color:#6b4e40}
.nb-paper{position:relative;width:800px;background:#fffdf8;box-shadow:0 1px 3px rgba(0,0,0,.06),0 8px 24px rgba(75,48,40,.08);border-radius:3px;overflow:hidden}
.tpl{position:absolute;inset:0;pointer-events:none}
.nb-text{position:relative;z-index:2;padding:56px 64px 64px}
.nb-paper.cornell .nb-text{padding-left:250px}
.nb-editor{font-family:var(--font-read);font-size:min(18px, calc(var(--line-gap) * 0.72));line-height:var(--line-gap);color:#2f201b;min-height:var(--line-gap);overflow-wrap:break-word}
.nb-editor p{margin:0}
.nb-editor p:empty::before{content:"\\00a0"}
.nb-editor h1{font-family:var(--font-display);font-size:42px;font-weight:700;line-height:calc(var(--line-gap) * 2);margin:0;color:#3a2620;letter-spacing:-.005em;text-decoration:underline;text-decoration-color:#c5a66d;text-decoration-thickness:3px;text-underline-offset:7px}
.nb-editor h2{font-family:var(--font-read);font-size:24px;font-weight:650;line-height:calc(var(--line-gap) * 2);margin:0 0 0 -16px;color:#7a4a35;border-left:4px solid #c98f7a;padding-left:12px}
.nb-editor h3{font-family:var(--font-ui);font-size:15px;font-weight:700;line-height:var(--line-gap);margin:0;letter-spacing:.08em;color:#526b79;text-transform:uppercase}
.nb-editor h1 span[style*="font-size"],.nb-editor h2 span[style*="font-size"],.nb-editor h3 span[style*="font-size"]{font-size:inherit!important}
.nb-editor ul,.nb-editor ol{margin:0;padding-left:1.4em}
.nb-editor li p{margin:0}
.nb-editor blockquote{margin:0;border-left:3px solid #c5a66d;padding-left:14px;color:#6b4e40}
.nb-editor mark{border-radius:2px;padding:0 1px}
.nb-editor table{border-collapse:collapse;width:100%;margin:8px 0;table-layout:fixed;background:#fffdf8}
.nb-editor td,.nb-editor th{border:1px solid #d5c1a4;padding:4px 8px;vertical-align:top;line-height:calc(var(--line-gap) - 4px)}
.nb-editor th{background:#f4eee4;font-weight:600}
.nb-editor img{max-width:100%;border-radius:6px;display:block;margin:8px 0}
.nb-editor hr{border:0;border-top:1px solid #d5c1a4;margin:15px 0 16px}
.cornell-cue{position:absolute;left:0;top:0;width:210px;bottom:170px;padding:56px 16px 16px 24px;z-index:2}
.cornell-sum{position:absolute;left:0;right:0;bottom:0;height:170px;padding:30px 32px 16px;z-index:2}
.cornell-cue div,.cornell-sum div{font-family:var(--font-read);font-size:16px;line-height:32px;color:#4b3028;white-space:pre-wrap;overflow-wrap:break-word}
.cornell-h{position:absolute;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#a08a76;font-weight:700;font-family:var(--font-ui)}
.layer{position:absolute;inset:0;z-index:2}
.obj{position:absolute}
.obj img{width:100%;height:100%;display:block;border-radius:4px}
.free-table{width:100%;border-collapse:collapse;table-layout:fixed;background:#fffdf8;font-family:var(--font-read);font-size:16px;line-height:1.45;border:1.5px solid color-mix(in srgb, var(--acc) 80%, #3a2620)}
.free-table td{border:1px solid color-mix(in srgb, var(--acc) 60%, #d5c1a4);vertical-align:top;word-break:break-word;padding:4px 8px}
.free-table tr.head td{background:color-mix(in srgb, var(--acc) 32%, #fff);font-weight:650}
.free-table tr:not(.head):nth-child(even) td{background:color-mix(in srgb, var(--acc) 7%, #fffdf8)}
.free-table .cell{min-height:1.45em;white-space:pre-wrap}
img.ink{position:absolute;left:0;top:0;width:800px;z-index:5;pointer-events:none}
img.ink.hl{z-index:3;mix-blend-mode:multiply}
.paper-note{position:absolute;z-index:2;--note:#f7dd72;background:linear-gradient(180deg,rgba(255,255,255,.28),rgba(255,255,255,0) 22%),linear-gradient(135deg,rgba(0,0,0,0) 70%,rgba(0,0,0,.05) 100%),var(--note);border-radius:2px 2px 3px 3px;box-shadow:0 1px 1px rgba(0,0,0,.08),0 4px 6px -2px rgba(0,0,0,.18),0 14px 18px -12px rgba(0,0,0,.35)}
.paper-note div{position:absolute;inset:0;overflow:hidden;font-family:var(--font-read);font-size:17px;line-height:1.4;color:#2f2418;padding:22px 12px 10px;white-space:pre-wrap;overflow-wrap:break-word}
.tb-box{position:absolute;z-index:6;white-space:pre-wrap;word-break:break-word;padding:2px 4px;border-radius:4px;font-family:var(--font-read);line-height:1.4}
@media print{body{background:#fff;padding:0}.sheet{break-after:page;margin:0}.nb-paper{box-shadow:none}.book>h1,.book>.meta{display:none}}
`;
  const made = new Date().toLocaleDateString("vi-VN");
  const doc = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=840"><title>${esc(nb.title)}</title>${fontLinks}<style>${css}</style></head><body><div class="book"><h1>${esc(nb.title)}</h1><p class="meta">${pages.length} trang · xuất ngày ${made}${skipped ? ` · bỏ qua ${skipped} trang trống` : ""}</p>${sheets.join("")}</div></body></html>`;
  const blob = new Blob([doc], { type: "text/html" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${nb.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "So tay"}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return { pages: sheets.length, skipped };
}
