"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { Bookmark, BookOpen, Trash2, Printer, FileText, Copy } from "lucide-react";
import { db } from "@/lib/db";
import { saveToBooks } from "@/lib/save";
import Markdown from "@/components/Markdown";
import MindMap, { mindmapToMarkdown } from "@/components/MindMap";
import { KIND_INFO } from "@/components/kinds";
import { usePageTitle } from "@/components/AppShell";
import { useState } from "react";
import type { MindNode } from "@/lib/types";

export default function ResourcePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const r = useLiveQuery(() => db.resources.get(id), [id]);
  const [msg, setMsg] = useState<string | null>(null);
  usePageTitle(r?.title);
  if (r === undefined) return <div className="content"><span className="spinner" /></div>;
  if (r === null) return <div className="content"><div className="empty" style={{ marginTop: 30 }}><h3>Không tìm thấy mục này</h3></div></div>;
  const md = r.markdown ?? (r.mindmap ? `# ${r.title}\n\n${mindmapToMarkdown(r.mindmap as MindNode)}` : "");
  return (
    <div className="content">
      <div className="row wrap no-print" style={{ margin: "14px 0 22px" }}>
        <span className="badge gold">{KIND_INFO[r.kind]?.icon} {KIND_INFO[r.kind]?.label}</span>
        <div className="grow" />
        <button className={`btn small ${r.bookmarked ? "on" : ""}`} onClick={() => db.resources.update(r.id, { bookmarked: !r.bookmarked })}><Bookmark size={15} /> {r.bookmarked ? "Đã đánh dấu" : "Đánh dấu"}</button>
        <button className="btn small" onClick={async () => { const x = await saveToBooks(md, r.title); setMsg(`/books/${x.notebookId}`); }}><BookOpen size={15} /> Lưu vào Sổ tay</button>
        <button className="btn small" onClick={() => navigator.clipboard?.writeText(md)}><Copy size={15} /> Sao chép</button>
        <button className="btn small" onClick={() => window.print()}><Printer size={15} /> In / PDF</button>
        <button className="btn small danger" onClick={async () => { if (confirm("Xóa mục này khỏi Smart Library?")) { await db.resources.delete(r.id); router.push("/library"); } }}><Trash2 size={15} /></button>
      </div>
      {msg && <div className="notice gold no-print" style={{ marginBottom: 16 }}>Đã lưu thành trang mới. <Link href={msg} style={{ fontWeight: 600, color: "var(--mocha)" }}>Mở sổ tay →</Link></div>}
      {r.sources.length > 0 && (
        <div className="row wrap small soft" style={{ marginBottom: 18 }}>
          Nguồn:
          {r.sources.map((s) => (
            <Link key={s.id} href={s.kind === "doc" ? `/documents/${s.id}` : `/books/${s.id}`} className="chip"><FileText size={13} /> {s.name}</Link>
          ))}
        </div>
      )}
      <article className="card pad-l" style={{ padding: "34px 40px" }}>
        {r.mindmap ? (<><h1 style={{ marginBottom: 18 }}>{r.title}</h1><MindMap root={r.mindmap as MindNode} /></>) : <Markdown text={md} />}
      </article>
      <p className="tiny muted" style={{ marginTop: 12 }}>Tạo lúc {new Date(r.createdAt).toLocaleString("vi-VN")}. Trích dẫn [S#] tương ứng các đoạn trong tài liệu nguồn tại thời điểm tạo.</p>
    </div>
  );
}
