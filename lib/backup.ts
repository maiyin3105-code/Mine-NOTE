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

/** Full backup of every table, including original files, as one JSON file. */
export async function exportBackup(onStatus?: (s: string) => void) {
  const dump: Record<string, unknown[]> = {};
  for (const t of db.tables) {
    onStatus?.(`Đang đóng gói ${t.name}…`);
    dump[t.name] = (await encode(await t.toArray())) as unknown[];
  }
  const blob = new Blob([JSON.stringify({ app: "the-knowledge-desk", version: 1, exportedAt: new Date().toISOString(), tables: dump })], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const d = new Date();
  a.download = `knowledge-desk-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  await db.kv.put({ key: "last-backup", value: Date.now() });
  onStatus?.(`Đã tạo bản sao lưu (${(blob.size / 1024 / 1024).toFixed(1)} MB).`);
}

/** Replaces all local data with the contents of a backup file. */
export async function importBackup(file: File, onStatus?: (s: string) => void) {
  const json = JSON.parse(await file.text());
  if (json.app !== "the-knowledge-desk" || !json.tables) throw new Error("Đây không phải tệp sao lưu của The Knowledge Desk.");
  await db.transaction("rw", db.tables, async () => {
    for (const t of db.tables) {
      await t.clear();
      const rows = json.tables[t.name];
      if (Array.isArray(rows) && rows.length) {
        onStatus?.(`Đang khôi phục ${t.name}…`);
        await t.bulkPut(decode(rows) as never[]);
      }
    }
  });
  onStatus?.("Khôi phục xong. Đang tải lại…");
  setTimeout(() => location.reload(), 800);
}

export async function clearAll() {
  await db.transaction("rw", db.tables, async () => { for (const t of db.tables) await t.clear(); });
}
