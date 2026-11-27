"use client";
import { db } from "./db";

const BLOB = "__blob__";

async function blobToB64(b: Blob): Promise<{ [BLOB]: true; type: string; data: string; name?: string }> {
  const data: string = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res((r.result as string).split(",")[1] ?? "");
    r.onerror = rej;
    r.readAsDataURL(b);
  });
  return { [BLOB]: true, type: b.type, data, name: (b as File).name };
}
function b64ToBlob(o: { type: string; data: string; name?: string }) {
  const bin = atob(o.data);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return o.name ? new File([arr], o.name, { type: o.type }) : new Blob([arr], { type: o.type });
}

async function encode(v: unknown): Promise<unknown> {
  if (v instanceof Blob) return blobToB64(v);
  if (Array.isArray(v)) return Promise.all(v.map(encode));
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = await encode(x);
    return out;
  }
  return v;
}
function decode(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (o[BLOB]) return b64ToBlob(o as unknown as { type: string; data: string; name?: string });
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) out[k] = decode(x);
    return out;
  }
  return v;
}

/** Packs every table, including original files, into one JSON file (nothing is uploaded anywhere). */
export async function buildBackup(onStatus?: (s: string) => void): Promise<File> {
  const dump: Record<string, unknown[]> = {};
  for (const t of db.tables) {
    onStatus?.(`Đang đóng gói ${t.name}…`);
    dump[t.name] = (await encode(await t.toArray())) as unknown[];
  }
  const d = new Date();
  const name = `mine-note-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`;
  const file = new File([JSON.stringify({ app: "mine-note", version: 2, exportedAt: d.toISOString(), tables: dump })], name, { type: "application/json" });
  onStatus?.(`Bản sao lưu sẵn sàng (${(file.size / 1024 / 1024).toFixed(1)} MB).`);
  return file;
}

/** Downloads the file (on iPad Safari this opens the download/preview where you can "Save to Files"). */
export async function downloadBackup(file: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  await db.kv.put({ key: "last-backup", value: Date.now() });
}

/** Opens the iPad share sheet so the backup can go to Files / iCloud Drive / AirDrop. Returns false if unsupported. */
export async function shareBackup(file: File): Promise<boolean> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (!nav.share || !nav.canShare?.({ files: [file] })) return false;
  try {
    await nav.share({ files: [file], title: "Sao lưu MINE NOTE" });
    await db.kv.put({ key: "last-backup", value: Date.now() });
    return true;
  } catch (e) {
    if ((e as Error).name === "AbortError") return true; // user closed the sheet
    return false;
  }
}

/** One-step backup used by older code paths. */
export async function exportBackup(onStatus?: (s: string) => void) {
  await downloadBackup(await buildBackup(onStatus));
}

export interface BackupPreview {
  json: { app: string; version: number; exportedAt?: string; tables: Record<string, unknown[]> };
  exportedAt: string | null;
  counts: { documents: number; notebooks: number; pages: number; annotations: number; cards: number; resources: number };
  sizeMB: number;
}

const APP_IDS = ["mine-note", "the-knowledge-desk"];

/** Reads and validates a backup file without touching current data. */
export async function readBackup(file: File): Promise<BackupPreview> {
  let json: BackupPreview["json"];
  try { json = JSON.parse(await file.text()); } catch { throw new Error("Tệp bị hỏng hoặc không phải tệp JSON."); }
  if (!json || !APP_IDS.includes(json.app) || !json.tables || typeof json.tables !== "object") throw new Error("Đây không phải tệp sao lưu của MINE NOTE.");
  const n = (t: string) => (Array.isArray(json.tables[t]) ? json.tables[t].length : 0);
  return {
    json,
    exportedAt: json.exportedAt ?? null,
    counts: { documents: n("documents"), notebooks: n("notebooks"), pages: n("pages"), annotations: n("annotations"), cards: n("cards"), resources: n("resources") },
    sizeMB: file.size / 1024 / 1024,
  };
}

/** Replaces all local data with the contents of a validated backup. Runs in one transaction: if anything fails, nothing changes. */
export async function restoreBackup(preview: BackupPreview, onStatus?: (s: string) => void) {
  const json = preview.json;
  const decoded: Record<string, never[]> = {};
  for (const t of db.tables) {
    const rows = json.tables[t.name];
    if (Array.isArray(rows) && rows.length) decoded[t.name] = decode(rows) as never[];
  }
  onStatus?.("Đang khôi phục…");
  await db.transaction("rw", db.tables, async () => {
    for (const t of db.tables) {
      await t.clear();
      if (decoded[t.name]) await t.bulkPut(decoded[t.name]);
    }
  });
  try { localStorage.removeItem("kd-settings-mirror"); localStorage.removeItem("kd-theme-vars"); } catch { /* ignore */ }
  onStatus?.("Khôi phục xong. Đang tải lại…");
  setTimeout(() => location.reload(), 800);
}

/** Kept for compatibility: validate then restore. */
export async function importBackup(file: File, onStatus?: (s: string) => void) {
  return restoreBackup(await readBackup(file), onStatus);
}

export async function clearAll() {
  await db.transaction("rw", db.tables, async () => { for (const t of db.tables) await t.clear(); });
}
