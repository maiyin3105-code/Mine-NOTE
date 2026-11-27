"use client";
// Client side of the AI integration: picks relevant passages from the user's own
// documents/notes (local keyword retrieval) and calls the server routes, which hold the API key.

import { db } from "./db";
import type { ChunkRef, ExplainLevel, SourceRef } from "./types";

export type AiLang = "vi" | "en" | "bilingual";

let statusCache: Promise<{ configured: boolean; model: string }> | null = null;
export function aiStatus(force = false) {
  if (!statusCache || force) {
    statusCache = fetch("/api/ai/status", { cache: "no-store" })
      .then((r) => r.json())
      .catch(() => ({ configured: false, model: "" }));
  }
  return statusCache;
}

export class AiError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

// ---------------- corpus & retrieval ----------------
export interface Selection { docIds: string[]; notebookIds: string[] }

export async function listSources(sel: Selection): Promise<SourceRef[]> {
  const docs = await db.documents.bulkGet(sel.docIds);
  const nbs = await db.notebooks.bulkGet(sel.notebookIds);
  return [
    ...docs.filter(Boolean).map((d) => ({ id: d!.id, kind: "doc" as const, name: d!.name })),
    ...nbs.filter(Boolean).map((n) => ({ id: n!.id, kind: "notebook" as const, name: n!.title })),
  ];
}

type RawChunk = Omit<ChunkRef, "tag">;

export async function buildCorpus(sel: Selection, pageRange?: { from: number; to: number }): Promise<RawChunk[]> {
  const out: RawChunk[] = [];
  for (const id of sel.docIds) {
    const d = await db.documents.get(id);
    if (!d) continue;
    let pages = await db.docPages.where("docId").equals(id).sortBy("index");
    if (pageRange && sel.docIds.length === 1) pages = pages.filter((p) => p.index >= pageRange.from - 1 && p.index <= pageRange.to - 1);
    const unit = d.type === "pptx" ? "slide" : "tr.";
    for (const p of pages) {
      if (!p.text.trim()) continue;
      for (const part of split(p.text, 1800)) {
        out.push({ sourceId: id, kind: "doc", name: d.name, page: p.index, pageLabel: `${unit} ${p.index + 1}`, text: part });
      }
    }
  }
  for (const id of sel.notebookIds) {
    const nb = await db.notebooks.get(id);
    if (!nb) continue;
    const pages = await db.pages.where("notebookId").equals(id).sortBy("order");
    pages.forEach((p, i) => {
      const txt = [p.cornellCue && `Gợi ý: ${p.cornellCue}`, p.text, p.cornellSummary && `Tóm tắt: ${p.cornellSummary}`].filter(Boolean).join("\n");
      if (!txt.trim()) return;
      for (const part of split(txt, 1800)) out.push({ sourceId: id, kind: "notebook", name: `Sổ tay: ${nb.title}`, page: i, pageLabel: `trang “${p.title}”`, text: part });
    });
  }
  return out;
}

function split(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const parts: string[] = [];
  let cur = "";
  for (const para of text.split(/\n+/)) {
    if ((cur + para).length > max && cur) { parts.push(cur); cur = ""; }
    if (para.length > max) {
      for (let i = 0; i < para.length; i += max) parts.push(para.slice(i, i + max));
    } else cur += (cur ? "\n" : "") + para;
  }
  if (cur) parts.push(cur);
  return parts;
}

const STOP = new Set("la va cua cac nhung mot cho voi trong duoc khi nay thi the de co khong gi nao the what is the of and to in a an for on are be how why which giai thich giup minh toi ban hay ve".split(" "));
export function tokens(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d")
    .split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !STOP.has(t));
}

/** BM25 ranking; returns every chunk when the corpus is small enough to send whole. */
export function rank(query: string, chunks: RawChunk[], opts: { k?: number; fullUnder?: number } = {}): ChunkRef[] {
  const k = opts.k ?? 14;
  const fullUnder = opts.fullUnder ?? 60000;
  const total = chunks.reduce((a, c) => a + c.text.length, 0);
  let picked: RawChunk[];
  if (total <= fullUnder) picked = chunks;
  else {
    const q = Array.from(new Set(tokens(query)));
    const docs = chunks.map((c) => tokens(c.text));
    const N = docs.length;
    const avg = docs.reduce((a, d) => a + d.length, 0) / Math.max(1, N);
    const df: Record<string, number> = {};
    docs.forEach((d) => new Set(d).forEach((t) => (df[t] = (df[t] ?? 0) + 1)));
    const scores = docs.map((d, i) => {
      const tf: Record<string, number> = {};
      d.forEach((t) => (tf[t] = (tf[t] ?? 0) + 1));
      let s = 0;
      for (const t of q) {
        if (!tf[t]) continue;
        const idf = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5));
        s += idf * ((tf[t] * 2.2) / (tf[t] + 1.2 * (0.25 + 0.75 * (d.length / avg))));
      }
      return { i, s };
    });
    const top = scores.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.i);
    // no keyword match: fall back to the beginning of each source
    const idx = top.length ? top : chunks.map((_, i) => i).slice(0, Math.min(8, chunks.length));
    picked = idx.sort((a, b) => a - b).map((i) => chunks[i]);
  }
  return picked.map((c, i) => ({ ...c, tag: `S${i + 1}` }));
}

/** For whole-document generation (summaries etc.). Caps size and reports truncation. */
export function wholeCorpus(chunks: RawChunk[], maxChars = 220000): { refs: ChunkRef[]; truncated: boolean; usedChars: number } {
  const refs: ChunkRef[] = [];
  let used = 0;
  let truncated = false;
  for (const c of chunks) {
    if (used + c.text.length > maxChars) { truncated = true; break; }
    used += c.text.length;
    refs.push({ ...c, tag: `S${refs.length + 1}` });
  }
  return { refs, truncated, usedChars: used };
}

export const forWire = (refs: ChunkRef[]) => refs.map((r) => ({ tag: r.tag, name: r.name, pageLabel: r.pageLabel, text: r.text }));

// ---------------- network ----------------
async function readError(res: Response): Promise<AiError> {
  try {
    const j = await res.json();
    return new AiError(j.error || "api", j.message || `Lỗi ${res.status}`);
  } catch {
    return new AiError("api", `Lỗi ${res.status} từ máy chủ.`);
  }
}

export async function streamAI(
  path: "/api/ai/chat" | "/api/ai/generate",
  body: unknown,
  onText: (full: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new AiError("network", "Không kết nối được. Kiểm tra mạng Internet rồi thử lại.");
  }
  if (!res.ok || !res.body) throw await readError(res);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let full = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    full += dec.decode(value, { stream: true });
    const m = full.match(/\[\[ERROR:([\s\S]*?)\]\]\s*$/);
    if (m) { onText(full.slice(0, m.index).trim()); throw new AiError("api", m[1]); }
    onText(full);
  }
  return full;
}

export async function jsonAI<T>(body: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api/ai/json", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new AiError("network", "Không kết nối được. Kiểm tra mạng Internet rồi thử lại.");
  }
  if (!res.ok) throw await readError(res);
  const j = await res.json();
  return j.data as T;
}

export interface AiPrefs { language: AiLang; level: ExplainLevel }
