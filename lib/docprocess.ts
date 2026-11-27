"use client";
// Client-side document processing: text extraction, pagination, thumbnails and OCR.
// The original file is always kept unchanged in the `files` table.

import { db, logActivity, uid } from "./db";
import type { DocPage, DocRecord, DocType, OutlineItem } from "./types";

type PdfjsModule = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfjsModule> | null = null;

export function getPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((m) => {
      m.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      return m;
    });
  }
  return pdfjsPromise;
}

export const ACCEPT = ".pdf,.ppt,.pptx,.doc,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,.heic,image/*,application/pdf,text/plain";

export function detectType(file: File): DocType | null {
  const n = file.name.toLowerCase();
  if (n.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (n.endsWith(".docx")) return "docx";
  if (n.endsWith(".doc")) return "doc";
  if (n.endsWith(".pptx")) return "pptx";
  if (n.endsWith(".ppt")) return "ppt";
  if (n.endsWith(".txt") || n.endsWith(".md") || file.type === "text/plain") return "txt";
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|heic)$/.test(n)) return "image";
  return null;
}

export const TYPE_LABEL: Record<DocType, string> = {
  pdf: "PDF", docx: "Word", doc: "Word (cũ)", pptx: "PowerPoint", ppt: "PowerPoint (cũ)", image: "Ảnh", txt: "Văn bản",
};

const PAGE_W = 800;
const PAGE_H = 1131; // A4 ratio
const PAD_V = 64;

/** Splits HTML into page-sized chunks by measuring rendered blocks at the reader width. */
function paginateHtml(html: string, className = "html-page"): string[] {
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden;";
  const page = document.createElement("div");
  page.className = className;
  page.style.position = "static";
  page.innerHTML = html;
  host.appendChild(page);
  document.body.appendChild(host);
  const limit = PAGE_H - PAD_V * 2;
  const pages: string[] = [];
  let cur: string[] = [];
  let used = 0;
  const kids = Array.from(page.children) as HTMLElement[];
  for (const el of kids) {
    const style = getComputedStyle(el);
    const h = el.offsetHeight + parseFloat(style.marginTop || "0") + parseFloat(style.marginBottom || "0");
    if (used + h > limit && cur.length) {
      pages.push(cur.join(""));
      cur = [];
      used = 0;
    }
    cur.push(el.outerHTML);
    used += h;
  }
  if (cur.length) pages.push(cur.join(""));
  document.body.removeChild(host);
  return pages.length ? pages : [html || "<p></p>"];
}

function htmlToText(html: string) {
  const d = document.createElement("div");
  d.innerHTML = html.replace(/<\/(p|h\d|li|tr|div)>/g, "</$1>\n");
  return (d.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
}

async function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = rej;
    r.readAsDataURL(b);
  });
}

async function imageThumb(blob: Blob, w = 260): Promise<string | undefined> {
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = Math.round((bmp.height / bmp.width) * w);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  } catch {
    return undefined;
  }
}

/** Generated paper-style thumbnail for text-based documents (Word, PowerPoint, TXT). */
function textThumb(title: string, body: string, slide = false): string | undefined {
  try {
    const w = 260, h = slide ? 195 : 347;
    const c = document.createElement("canvas");
    c.width = w * 2; c.height = h * 2;
    const g = c.getContext("2d")!;
    g.scale(2, 2);
    g.fillStyle = "#fffdf8"; g.fillRect(0, 0, w, h);
    if (slide) { g.fillStyle = "#c5a66d"; g.fillRect(18, 48, 60, 2); }
    g.fillStyle = "#3a2620";
    g.font = `600 ${slide ? 17 : 15}px Georgia, serif`;
    const wrap = (text: string, x: number, y: number, max: number, lh: number, lines: number) => {
      const words = text.split(/\s+/);
      let line = "", n = 0;
      for (const wd of words) {
        const t = line ? line + " " + wd : wd;
        if (g.measureText(t).width > max && line) { g.fillText(line, x, y); y += lh; line = wd; if (++n >= lines) return y; }
        else line = t;
      }
      if (line && n < lines) { g.fillText(line, x, y); y += lh; }
      return y;
    };
    let y = wrap(title, 18, 32, w - 36, 20, 2) + 8;
    g.fillStyle = "#6b4e40";
    g.font = "10px Georgia, serif";
    wrap(body.replace(/\s+/g, " ").slice(0, 900), 18, y, w - 36, 14, slide ? 7 : 19);
    return c.toDataURL("image/jpeg", 0.8);
  } catch { return undefined; }
}

// ---------- PDF ----------
async function processPdf(doc: DocRecord, buf: ArrayBuffer) {
  const pdfjs = await getPdfjs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const pages: DocPage[] = [];
  let scanned = 0;
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    let text = "";
    for (const it of tc.items as Array<{ str?: string; hasEOL?: boolean }>) {
      if (typeof it.str !== "string") continue;
      text += it.str;
      text += it.hasEOL ? "\n" : "";
    }
    text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    const needsOcr = text.replace(/\s/g, "").length < 25;
    if (needsOcr) scanned++;
    pages.push({ id: `${doc.id}:${i - 1}`, docId: doc.id, index: i - 1, text, needsOcr });
    page.cleanup();
  }
  // thumbnail
  try {
    const p1 = await pdf.getPage(1);
    const vp0 = p1.getViewport({ scale: 1 });
    const vp = p1.getViewport({ scale: 260 / vp0.width });
    const c = document.createElement("canvas");
    c.width = Math.floor(vp.width);
    c.height = Math.floor(vp.height);
    await p1.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
    doc.thumbnail = c.toDataURL("image/jpeg", 0.78);
  } catch { /* thumbnail optional */ }
  // outline / table of contents
  try {
    const outline = await pdf.getOutline();
    const items: OutlineItem[] = [];
    const walk = async (nodes: Awaited<ReturnType<typeof pdf.getOutline>>, level: number) => {
      for (const n of nodes ?? []) {
        let page = -1;
        try {
          const dest = typeof n.dest === "string" ? await pdf.getDestination(n.dest) : n.dest;
          if (dest && dest[0]) page = await pdf.getPageIndex(dest[0]);
        } catch { /* ignore */ }
        if (page >= 0) items.push({ title: n.title, page, level });
        if (n.items?.length && level < 3) await walk(n.items, level + 1);
      }
    };
    await walk(outline, 0);
    if (items.length) doc.outline = items;
  } catch { /* no outline */ }
  doc.pageCount = pdf.numPages;
  doc.ocrState = scanned === 0 ? "none" : "needed";
  await pdf.loadingTask.destroy();
  return pages;
}

// ---------- DOCX ----------
async function processDocx(doc: DocRecord, buf: ArrayBuffer) {
  const mammoth = await import("mammoth");
  const res = await mammoth.convertToHtml({ arrayBuffer: buf });
  const htmlPages = paginateHtml(res.value || "<p>(Tài liệu trống)</p>");
  const outline: OutlineItem[] = [];
  const pages: DocPage[] = htmlPages.map((html, i) => {
    const d = document.createElement("div");
    d.innerHTML = html;
    d.querySelectorAll("h1,h2,h3").forEach((h) =>
      outline.push({ title: h.textContent?.trim() || "", page: i, level: Number(h.tagName[1]) - 1 }));
    return { id: `${doc.id}:${i}`, docId: doc.id, index: i, html, text: htmlToText(html) };
  });
  doc.outline = outline.filter((o) => o.title);
  doc.thumbnail = textThumb(outline[0]?.title || doc.name, pages[0]?.text.slice((outline[0]?.title || "").length) ?? "");
  doc.pageCount = pages.length;
  doc.ocrState = "none";
  return pages;
}

// ---------- PPTX ----------
async function processPptx(doc: DocRecord, buf: ArrayBuffer) {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buf);
  const slideFiles = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]));
  const parser = new DOMParser();
  const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
  const paras = (xml: Document | Element) =>
    Array.from(xml.getElementsByTagNameNS(A, "p"))
      .map((p) => ({
        text: Array.from(p.getElementsByTagNameNS(A, "t")).map((t) => t.textContent || "").join(""),
        lvl: Number(p.getElementsByTagNameNS(A, "pPr")[0]?.getAttribute("lvl") || 0),
      }))
      .filter((p) => p.text.trim());
  const pages: DocPage[] = [];
  const outline: OutlineItem[] = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const f = slideFiles[i];
    const xml = parser.parseFromString(await zip.file(f)!.async("text"), "application/xml");
    let title = "";
    const body: { text: string; lvl: number }[] = [];
    for (const sp of Array.from(xml.getElementsByTagNameNS(P, "sp"))) {
      const ph = sp.getElementsByTagNameNS(P, "ph")[0];
      const t = ph?.getAttribute("type");
      const ps = paras(sp);
      if (!title && (t === "title" || t === "ctrTitle")) title = ps.map((p) => p.text).join(" ");
      else body.push(...ps);
    }
    // tables inside graphic frames
    for (const gf of Array.from(xml.getElementsByTagNameNS(P, "graphicFrame"))) body.push(...paras(gf));
    // notes + images through relationships
    const relPath = f.replace("slides/", "slides/_rels/") + ".rels";
    let notes = "";
    const imgs: string[] = [];
    const relFile = zip.file(relPath);
    if (relFile) {
      const rels = parser.parseFromString(await relFile.async("text"), "application/xml");
      for (const r of Array.from(rels.getElementsByTagName("Relationship"))) {
        const type = r.getAttribute("Type") || "";
        const target = r.getAttribute("Target") || "";
        const full = target.startsWith("../") ? "ppt/" + target.slice(3) : "ppt/slides/" + target;
        if (type.endsWith("/notesSlide")) {
          const nf = zip.file(full);
          if (nf) {
            const nx = parser.parseFromString(await nf.async("text"), "application/xml");
            notes = paras(nx).map((p) => p.text).filter((t) => !/^\d+$/.test(t)).join("\n");
          }
        } else if (type.endsWith("/image") && imgs.length < 3 && /\.(png|jpe?g|gif|webp)$/i.test(full)) {
          const imf = zip.file(full);
          if (imf) {
            const blob = await imf.async("blob");
            if (blob.size < 1_500_000) {
              const ext = full.split(".").pop()!.toLowerCase().replace("jpg", "jpeg");
              imgs.push(await blobToDataUrl(new Blob([blob], { type: `image/${ext}` })));
            }
          }
        }
      }
    }
    if (!title && body.length) title = body.shift()!.text;
    const list = body.length
      ? `<ul>${body.map((b) => `<li style="margin-left:${b.lvl * 22}px">${escapeHtml(b.text)}</li>`).join("")}</ul>`
      : "";
    const imgHtml = imgs.map((s) => `<img src="${s}" alt="" style="max-height:300px;margin:10px auto;display:block"/>`).join("");
    const html = `<div class="slide-title">${escapeHtml(title || `Slide ${i + 1}`)}</div>${list}${imgHtml}${notes ? `<div class="slide-notes"><b>Ghi chú của người trình bày:</b><br/>${escapeHtml(notes).replace(/\n/g, "<br/>")}</div>` : ""}`;
    const text = [title, ...body.map((b) => b.text), notes ? `Ghi chú: ${notes}` : ""].filter(Boolean).join("\n");
    if (title) outline.push({ title, page: i, level: 0 });
    pages.push({ id: `${doc.id}:${i}`, docId: doc.id, index: i, html, text });
  }
  if (!pages.length) throw new Error("Không tìm thấy slide nào trong tệp.");
  doc.thumbnail = textThumb(outline[0]?.title || doc.name, pages[0].text.split("\n").slice(1).join(" · "), true);
  doc.outline = outline;
  doc.pageCount = pages.length;
  doc.ocrState = "none";
  return pages;
}

// ---------- TXT ----------
async function processTxt(doc: DocRecord, file: Blob) {
  const raw = await file.text();
  const paras = raw.replace(/\r\n/g, "\n").split(/\n{2,}/);
  const chunks: string[] = [];
  let cur = "";
  for (const p of paras) {
    if ((cur + p).length > 2600 && cur) { chunks.push(cur); cur = ""; }
    cur += (cur ? "\n\n" : "") + p;
  }
  if (cur || !chunks.length) chunks.push(cur);
  doc.pageCount = chunks.length;
  doc.ocrState = "none";
  doc.thumbnail = textThumb(doc.name, raw);
  return chunks.map((t, i) => ({ id: `${doc.id}:${i}`, docId: doc.id, index: i, text: t.trim(), html: escapeHtml(t) }));
}

// ---------- entry ----------
export async function addFiles(files: File[], folderId: string | null): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    const type = detectType(file);
    const id = uid();
    const now = Date.now();
    const doc: DocRecord = {
      id, name: file.name.replace(/\.[^.]+$/, ""), type: type ?? "txt", mime: file.type, size: file.size,
      folderId, category: "", tags: [], favorite: false, createdAt: now, updatedAt: now, lastOpenedAt: null,
      pageCount: 0, status: "processing", bookmarks: [], lastPage: 0,
    };
    if (!type) {
      doc.status = "unsupported";
      doc.statusMessage = "Định dạng tệp này chưa được hỗ trợ.";
    }
    await db.files.put({ id, blob: file });
    await db.documents.put(doc);
    ids.push(id);
    if (type) {
      processDoc(id).catch(() => {});
    }
    logActivity("upload", `Tải lên “${doc.name}”`, id);
  }
  return ids;
}

export async function processDoc(id: string) {
  const doc = await db.documents.get(id);
  const f = await db.files.get(id);
  if (!doc || !f) return;
  doc.status = "processing";
  doc.statusMessage = undefined;
  await db.documents.put(doc);
  try {
    let pages: DocPage[] = [];
    if (doc.type === "pdf") pages = await processPdf(doc, await f.blob.arrayBuffer());
    else if (doc.type === "docx") pages = await processDocx(doc, await f.blob.arrayBuffer());
    else if (doc.type === "pptx") pages = await processPptx(doc, await f.blob.arrayBuffer());
    else if (doc.type === "txt") pages = await processTxt(doc, f.blob);
    else if (doc.type === "image") {
      doc.thumbnail = await imageThumb(f.blob);
      doc.pageCount = 1;
      doc.ocrState = "needed";
      pages = [{ id: `${id}:0`, docId: id, index: 0, text: "", needsOcr: true }];
    } else {
      doc.status = "unsupported";
      doc.pageCount = 0;
      doc.statusMessage =
        doc.type === "doc"
          ? "Tệp .doc (Word 97–2003) không đọc được trong trình duyệt. Hãy mở bằng Word/Pages và lưu lại thành .docx hoặc PDF, rồi tải lên lại. Tệp gốc vẫn được giữ để bạn tải xuống."
          : "Tệp .ppt (PowerPoint 97–2003) không đọc được trong trình duyệt. Hãy lưu lại thành .pptx hoặc xuất PDF, rồi tải lên lại. Tệp gốc vẫn được giữ để bạn tải xuống.";
      await db.documents.put(doc);
      return;
    }
    await db.docPages.where("docId").equals(id).delete();
    await db.docPages.bulkPut(pages);
    doc.textChars = pages.reduce((a, p) => a + p.text.length, 0);
    doc.status = "ready";
    doc.updatedAt = Date.now();
    await db.documents.put(doc);
  } catch (e) {
    doc.status = "error";
    doc.statusMessage = `Không xử lý được tệp: ${(e as Error).message || e}. Tệp có thể bị hỏng hoặc được bảo vệ bằng mật khẩu.`;
    await db.documents.put(doc);
  }
}

// ---------- OCR ----------
type OcrWorker = Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>;
let workerPromise: Promise<OcrWorker> | null = null;
async function getOcr(onProgress?: (p: number) => void) {
  if (!workerPromise) {
    const T = await import("tesseract.js");
    workerPromise = T.createWorker(["vie", "eng"], 1, {
      workerPath: "/tesseract/worker.min.js",
      corePath: "/tesseract/",
      langPath: "/tesseract/lang",
      logger: (m: { status: string; progress: number }) => {
        if (m.status === "recognizing text") onProgressRef.cb?.(m.progress);
      },
    });
  }
  onProgressRef.cb = onProgress;
  try {
    return await workerPromise;
  } catch (e) {
    workerPromise = null; // allow a clean retry
    throw new Error(typeof e === "string" ? e : (e as Error)?.message || "Không khởi động được bộ nhận dạng chữ");
  }
}
const onProgressRef: { cb?: (p: number) => void } = {};

/**
 * Runs OCR on pages that have no text layer (scanned PDFs) or on an image document.
 * Language data (~15 MB, Vietnamese + English) is downloaded once by the browser.
 */
export async function runOcr(docId: string, onStatus: (s: string) => void, onlyPage?: number) {
  const doc = await db.documents.get(docId);
  const f = await db.files.get(docId);
  if (!doc || !f) return;
  onStatus("Đang tải bộ nhận dạng chữ (lần đầu có thể mất 1 phút)…");
  const worker = await getOcr();
  const pages = await db.docPages.where("docId").equals(docId).sortBy("index");
  const targets = pages.filter((p) => (onlyPage !== undefined ? p.index === onlyPage : p.needsOcr && !p.ocr));
  let done = 0;
  if (doc.type === "image") {
    onStatus("Đang nhận dạng chữ trong ảnh…");
    const { data } = await worker.recognize(f.blob);
    await db.docPages.put({ ...pages[0], text: data.text.trim(), ocr: true, needsOcr: false });
    done = 1;
  } else if (doc.type === "pdf") {
    const pdfjs = await getPdfjs();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await f.blob.arrayBuffer()) }).promise;
    for (const p of targets) {
      onStatus(`Đang nhận dạng trang ${p.index + 1} (${done + 1}/${targets.length})…`);
      const page = await pdf.getPage(p.index + 1);
      const vp = page.getViewport({ scale: 2 });
      const c = document.createElement("canvas");
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
      const { data } = await worker.recognize(c);
      await db.docPages.put({ ...p, text: data.text.trim(), ocr: true, needsOcr: false });
      done++;
    }
    await pdf.loadingTask.destroy();
  }
  const after = await db.docPages.where("docId").equals(docId).toArray();
  const remaining = after.filter((p) => p.needsOcr && !p.ocr).length;
  await db.documents.update(docId, {
    ocrState: remaining ? "partial" : "done",
    textChars: after.reduce((a, p) => a + p.text.length, 0),
    updatedAt: Date.now(),
  });
  onStatus(done ? `Đã nhận dạng ${done} trang.` : "Không có trang nào cần nhận dạng.");
  logActivity("ocr", `Nhận dạng chữ (OCR) cho “${doc.name}”`, docId);
}

export async function deleteDoc(id: string) {
  await db.transaction("rw", [db.documents, db.files, db.docPages, db.annotations], async () => {
    await db.documents.delete(id);
    await db.files.delete(id);
    await db.docPages.where("docId").equals(id).delete();
    await db.annotations.where("docId").equals(id).delete();
  });
}

export { PAGE_W, PAGE_H };
