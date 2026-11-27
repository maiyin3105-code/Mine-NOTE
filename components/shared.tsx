"use client";
import { useState } from "react";
import { FileText } from "lucide-react";
import { db, uid } from "@/lib/db";
import { TYPE_LABEL } from "@/lib/docprocess";
import type { DocRecord, Notebook } from "@/lib/types";
import { coverOf } from "@/lib/notebooks";
import { Modal } from "@/components/ui";

export function DocThumb({ doc }: { doc: DocRecord }) {
  return (
    <div className="doc-thumb">
      {doc.thumbnail ? (
        <img src={doc.thumbnail} alt="" className={doc.type === "image" || doc.type === "pptx" ? "contain" : ""} />
      ) : (
        <div className="col" style={{ alignItems: "center", gap: 8, color: "var(--mocha)", padding: 16, textAlign: "center" }}>
          <FileText size={34} strokeWidth={1.4} />
          <span className="tiny muted" style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{doc.name}</span>
        </div>
      )}
      <span className="type badge gold">{TYPE_LABEL[doc.type]}</span>
    </div>
  );
}

export function NewFolderModal({ open, onClose, kind }: { open: boolean; onClose: () => void; kind: "doc" | "book" }) {
  const [name, setName] = useState("");
  const save = async () => {
    if (!name.trim()) return;
    await db.folders.add({ id: uid(), name: name.trim(), kind, createdAt: Date.now() });
    setName("");
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Thư mục mới"
      actions={<><button className="btn" onClick={onClose}>Hủy</button><button className="btn primary" onClick={save}>Tạo</button></>}>
      <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Học kỳ 1 — Năm 3"
        onKeyDown={(e) => e.key === "Enter" && save()} />
    </Modal>
  );
}

export function Cover({ nb, small }: { nb: Pick<Notebook, "title" | "cover">; small?: boolean }) {
  const c = coverOf(nb.cover);
  return (
    <div className="cover" style={{ background: c.bg, color: c.ink, padding: small ? "10px 8px 10px 14px" : undefined }}>
      <span className="c-label" />
      <div className="c-title" style={small ? { fontSize: "0.85rem" } : undefined}>{nb.title}</div>
    </div>
  );
}

