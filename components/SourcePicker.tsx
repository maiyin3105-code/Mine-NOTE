"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { FileText, BookOpen, Search } from "lucide-react";
import { db } from "@/lib/db";
import type { Selection } from "@/lib/ai";

export default function SourcePicker({ value, onChange, compact }: { value: Selection; onChange: (s: Selection) => void; compact?: boolean }) {
  const docs = useLiveQuery(() => db.documents.toArray(), []) ?? [];
  const nbs = useLiveQuery(() => db.notebooks.toArray(), []) ?? [];
  const [q, setQ] = useState("");
  const t = q.toLowerCase();
  const fd = useMemo(() => docs.filter((d) => d.status === "ready" && d.name.toLowerCase().includes(t)).sort((a, b) => (b.lastOpenedAt ?? b.createdAt) - (a.lastOpenedAt ?? a.createdAt)), [docs, t]);
  const fn = useMemo(() => nbs.filter((n) => n.title.toLowerCase().includes(t)).sort((a, b) => b.updatedAt - a.updatedAt), [nbs, t]);
  const toggle = (kind: "doc" | "nb", id: string) => {
    if (kind === "doc") onChange({ ...value, docIds: value.docIds.includes(id) ? value.docIds.filter((x) => x !== id) : [...value.docIds, id] });
    else onChange({ ...value, notebookIds: value.notebookIds.includes(id) ? value.notebookIds.filter((x) => x !== id) : [...value.notebookIds, id] });
  };
  const n = value.docIds.length + value.notebookIds.length;
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row between">
        <span className="eyebrow">Nguồn kiến thức · {n}</span>
        {n > 0 && <button className="btn ghost small" style={{ minHeight: 30 }} onClick={() => onChange({ docIds: [], notebookIds: [] })}>Bỏ chọn</button>}
      </div>
      {(docs.length + nbs.length > 6 || !compact) && (
        <div style={{ position: "relative" }}>
          <Search size={15} style={{ position: "absolute", left: 10, top: 13, color: "var(--ink-mute)" }} />
          <input className="input" style={{ paddingLeft: 32, minHeight: 40 }} placeholder="Lọc nguồn…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      {docs.length + nbs.length === 0 && (
        <p className="small muted">Chưa có tài liệu hay sổ tay. <Link href="/documents" style={{ color: "var(--mocha)" }}>Tải tài liệu lên</Link> để AI học từ tài liệu của bạn.</p>
      )}
      <div style={{ maxHeight: compact ? 260 : 420, overflowY: "auto" }}>
        {fd.map((d) => (
          <label key={d.id} className="check-row">
            <input type="checkbox" checked={value.docIds.includes(d.id)} onChange={() => toggle("doc", d.id)} />
            <FileText size={15} color="var(--mocha)" style={{ flexShrink: 0 }} />
            <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</span>
            {(d.textChars ?? 0) < 50 && <span className="badge red" title="Chưa có chữ — cần OCR">OCR</span>}
          </label>
        ))}
        {fn.map((nb) => (
          <label key={nb.id} className="check-row">
            <input type="checkbox" checked={value.notebookIds.includes(nb.id)} onChange={() => toggle("nb", nb.id)} />
            <BookOpen size={15} color="var(--slate)" style={{ flexShrink: 0 }} />
            <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nb.title}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
