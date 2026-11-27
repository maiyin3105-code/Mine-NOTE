"use client";
import { marked } from "marked";
import { db, logActivity, uid } from "./db";
import { saveHtmlToNotebook } from "./notebooks";
import type { ChunkRef, MindNode, ResourceKind, SourceRef } from "./types";

const LABEL: Record<string, string> = {
  DEFINITION: "Định nghĩa", KEY: "Khái niệm then chốt", EXAMPLE: "Ví dụ", FORMULA: "Công thức", NOTE: "Lưu ý",
  WARNING: "Lỗi thường gặp", CASE: "Tình huống", SUMMARY: "Tóm tắt", OUTSIDE: "Kiến thức bổ sung (ngoài tài liệu)", CHECK: "Kiểm tra hiểu bài",
};

/** Markdown (AI output) → HTML suitable for a notebook page. Citations become readable source names. */
export function mdToHtml(md: string, refs?: ChunkRef[]) {
  const withSources = md
    .replace(/\[(S\d+(?:\s*[,;]\s*S\d+)*)\]/g, (_, g: string) => {
      const names = g.split(/\s*[,;]\s*/).map((t) => { const r = refs?.find((x) => x.tag === t); return r ? `${r.name}, ${r.pageLabel}` : t; });
      return ` <sup>(${names.join("; ")})</sup>`;
    })
    .replace(/==([^=\n]{1,80})==/g, "<mark>$1</mark>")
    .replace(/^>\s*\[!([A-Z]+)\]\s*(.*)$/gm, (_, k, rest) => `> **${LABEL[k] ?? k}${rest ? ": " + rest : ""}**\n>`);
  return marked.parse(withSources, { async: false }) as string;
}

export async function saveToBooks(md: string, title: string, refs?: ChunkRef[]) {
  const r = await saveHtmlToNotebook(mdToHtml(md, refs), title);
  logActivity("save", `Lưu “${title}” vào Sổ tay`, r.notebookId);
  return r;
}

export async function saveResource(kind: ResourceKind, title: string, sources: SourceRef[], md?: string, mindmap?: MindNode) {
  const id = uid();
  await db.resources.add({ id, kind, title, markdown: md, mindmap, sources, bookmarked: false, createdAt: Date.now() });
  logActivity("resource", `Lưu “${title}” vào Smart Library`, id);
  return id;
}
