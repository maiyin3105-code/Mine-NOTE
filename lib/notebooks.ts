"use client";
import { db, logActivity, uid } from "./db";
import type { Notebook, NotebookPage, TemplateKind } from "./types";
import { PATTERN_COVERS, designBg, designInk, designOf } from "./covers";

export const COVERS: { id: string; name: string; bg: string; ink: string }[] = [
  { id: "espresso", name: "Espresso", bg: "linear-gradient(160deg,#5a3a30,#3f2720)", ink: "#f4eee4" },
  { id: "mocha", name: "Mocha", bg: "linear-gradient(160deg,#8d6750,#6f4e3b)", ink: "#fbf6ee" },
  { id: "linen", name: "Linen", bg: "repeating-linear-gradient(45deg,#e9dcc6 0 2px,#e4d5bc 2px 4px)", ink: "#4b3028" },
  { id: "slate", name: "Slate", bg: "linear-gradient(160deg,#5f7a88,#46606d)", ink: "#f4eee4" },
  { id: "sage", name: "Sage", bg: "linear-gradient(160deg,#8e9b80,#6f7d63)", ink: "#f8f4ec" },
  { id: "rose", name: "Dusty Rose", bg: "linear-gradient(160deg,#c9a29a,#ad8178)", ink: "#fffaf5" },
  { id: "ivory-gold", name: "Ivory & Gold", bg: "linear-gradient(#f7f1e6,#efe5d3)", ink: "#4b3028" },
  { id: "silver", name: "Silver", bg: "linear-gradient(160deg,#cfd7db,#aab6bd)", ink: "#33424b" },
  { id: "marble", name: "Marble", bg: "radial-gradient(circle at 20% 30%,rgba(255,255,255,.7),transparent 40%),radial-gradient(circle at 80% 70%,rgba(184,195,201,.5),transparent 45%),linear-gradient(135deg,#ece7df,#d9d2c6)", ink: "#4b3028" },
  { id: "night", name: "Midnight", bg: "linear-gradient(160deg,#2f2a2e,#1f1b1e)", ink: "#c5a66d" },
];
/** Covers can be a preset id, a patterned preset ("pat-…"), your own design ("design:{…}") or a custom colour stored as "custom:#rrggbb". */
export function coverOf(id: string) {
  const d = designOf(id);
  if (d) return { id, name: PATTERN_COVERS.find((c) => c.id === id)?.name ?? "Bìa tự thiết kế", bg: designBg(d), ink: designInk(d) };
  if (id?.startsWith("custom:")) {
    const hex = id.slice(7);
    const n = parseInt(hex.replace("#", ""), 16);
    const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    return { id, name: "Màu riêng", bg: `linear-gradient(160deg, ${hex}, color-mix(in srgb, ${hex} 78%, #000))`, ink: lum > 0.6 ? "#3a2620" : "#fbf6ee" };
  }
  return COVERS.find((c) => c.id === id) ?? COVERS[0];
}

export const TEMPLATES: { id: TemplateKind; name: string; desc: string }[] = [
  { id: "blank", name: "Trống", desc: "Trang trắng, tự do" },
  { id: "lined", name: "Kẻ dòng", desc: "Dòng kẻ mảnh, dễ viết" },
  { id: "dotted", name: "Chấm", desc: "Lưới chấm nhẹ" },
  { id: "grid", name: "Ô vuông", desc: "Cho sơ đồ & công thức" },
  { id: "cornell", name: "Cornell", desc: "Gợi ý · Ghi chép · Tóm tắt" },
  { id: "study", name: "Study Notes", desc: "Mục tiêu · Ý chính · Ôn tập" },
];

export const PAPER_W = 800;
export const PAPER_H = 1131;

const STUDY_HTML = `<h2>Chủ đề</h2><p></p><h3>Mục tiêu học</h3><ul><li><p></p></li></ul><h3>Ý chính</h3><p></p><h3>Ví dụ</h3><p></p><h3>Câu hỏi ôn tập</h3><ol><li><p></p></li></ol><h3>Tóm tắt</h3><p></p>`;

export async function createNotebook(opts: { title: string; cover?: string; template?: TemplateKind; folderId?: string | null; category?: string }) {
  const now = Date.now();
  const nb: Notebook = {
    id: uid(), title: opts.title.trim() || "Sổ tay mới", cover: opts.cover ?? "espresso", folderId: opts.folderId ?? null,
    category: opts.category ?? "", favorite: false, template: opts.template ?? "lined", createdAt: now, updatedAt: now, lastOpenedAt: null,
  };
  await db.notebooks.add(nb);
  await addPage(nb.id, nb.template, "Trang 1");
  logActivity("notebook", `Tạo sổ tay “${nb.title}”`, nb.id);
  return nb;
}

export async function addPage(notebookId: string, template: TemplateKind, title?: string, html?: string, afterOrder?: number) {
  const pages = await db.pages.where("notebookId").equals(notebookId).sortBy("order");
  let order = pages.length ? pages[pages.length - 1].order + 1 : 0;
  if (afterOrder !== undefined) {
    order = afterOrder + 0.5;
  }
  const now = Date.now();
  const content = html ?? (template === "study" ? STUDY_HTML : "");
  const page: NotebookPage = {
    id: uid(), notebookId, order, title: title ?? `Trang ${pages.length + 1}`, template,
    content, text: htmlText(content), strokes: [], height: PAPER_H, createdAt: now, updatedAt: now,
  };
  await db.pages.add(page);
  if (afterOrder !== undefined) await renumber(notebookId);
  await db.notebooks.update(notebookId, { updatedAt: now });
  return page;
}

/** Event that tells the open page editor its title or order changed elsewhere (it saves the whole page). */
export const PAGE_META_EVENT = "mine-note:page-meta";
export type PageMetaPatch = Partial<Pick<NotebookPage, "title" | "order">>;

/** Changes a page's title or order, and tells the open editor first so its next save keeps the change. */
export async function setPageMeta(id: string, patch: PageMetaPatch) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(PAGE_META_EVENT, { detail: { id, patch } }));
  await db.pages.update(id, patch);
}

export async function renumber(notebookId: string) {
  const pages = await db.pages.where("notebookId").equals(notebookId).sortBy("order");
  await db.transaction("rw", db.pages, async () => {
    for (let i = 0; i < pages.length; i++) if (pages[i].order !== i) await setPageMeta(pages[i].id, { order: i });
  });
}

export async function duplicatePage(p: NotebookPage) {
  const now = Date.now();
  const copy: NotebookPage = { ...structuredClone(p), id: uid(), title: `${p.title} (bản sao)`, order: p.order + 0.5, createdAt: now, updatedAt: now };
  await db.pages.add(copy);
  await renumber(p.notebookId);
  return copy;
}

export async function duplicateNotebook(nb: Notebook) {
  const now = Date.now();
  const copy: Notebook = { ...nb, id: uid(), title: `${nb.title} (bản sao)`, createdAt: now, updatedAt: now, lastOpenedAt: null, favorite: false };
  await db.notebooks.add(copy);
  const pages = await db.pages.where("notebookId").equals(nb.id).toArray();
  await db.pages.bulkAdd(pages.map((p) => ({ ...structuredClone(p), id: uid(), notebookId: copy.id })));
  return copy;
}

export async function deleteNotebook(id: string) {
  await db.transaction("rw", db.notebooks, db.pages, async () => {
    await db.notebooks.delete(id);
    await db.pages.where("notebookId").equals(id).delete();
  });
}

export function htmlText(html: string) {
  if (typeof document === "undefined") return html.replace(/<[^>]+>/g, " ");
  const d = document.createElement("div");
  d.innerHTML = html.replace(/<\/(p|h\d|li|tr)>/g, "</$1>\n");
  return (d.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
}

/** Saves AI-generated content as a new page — never overwrites existing notes. */
export async function saveHtmlToNotebook(html: string, title: string, notebookId?: string) {
  let nbId = notebookId;
  if (!nbId) {
    let nb = (await db.notebooks.toArray()).find((n) => n.title === "AI Study Notes");
    if (!nb) {
      nb = await createNotebook({ title: "AI Study Notes", cover: "ivory-gold", template: "blank" });
      const first = await db.pages.where("notebookId").equals(nb.id).first();
      if (first && !first.text) await db.pages.delete(first.id);
    }
    nbId = nb.id;
  }
  const page = await addPage(nbId, "blank", title.slice(0, 80), html);
  return { notebookId: nbId, pageId: page.id };
}
