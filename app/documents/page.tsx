"use client";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { Upload, Search, Star, FolderPlus, Folder as FolderIcon, MoreHorizontal, FileText, Trash2, Download, Pencil, AlertCircle } from "lucide-react";
import { db, uid } from "@/lib/db";
import { ACCEPT, addFiles, deleteDoc, TYPE_LABEL } from "@/lib/docprocess";
import type { DocRecord } from "@/lib/types";
import { Empty, Modal, fmtSize, timeAgo } from "@/components/ui";
import { DocThumb, NewFolderModal } from "@/components/shared";

type Sort = "opened" | "added" | "name" | "size";

export default function DocumentsPage() {
  const docs = useLiveQuery(() => db.documents.toArray(), []) ?? [];
  const folders = useLiveQuery(() => db.folders.where("kind").equals("doc").sortBy("name"), []) ?? [];
  const [q, setQ] = useState("");
  const [folder, setFolder] = useState<string | "all" | "fav" | "recent">("all");
  const [cat, setCat] = useState("");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState<Sort>("opened");
  const [deep, setDeep] = useState(false);
  const [contentHits, setContentHits] = useState<Set<string> | null>(null);
  const [edit, setEdit] = useState<DocRecord | null>(null);
  const [newFolder, setNewFolder] = useState(false);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const categories = useMemo(() => Array.from(new Set(docs.map((d) => d.category).filter(Boolean))).sort(), [docs]);
  const tags = useMemo(() => Array.from(new Set(docs.flatMap((d) => d.tags))).sort(), [docs]);

  const runDeep = async (term: string) => {
    if (!term.trim()) { setContentHits(null); return; }
    const t = term.toLowerCase();
    const hits = new Set<string>();
    await db.docPages.each((p) => { if (p.text.toLowerCase().includes(t)) hits.add(p.docId); });
    setContentHits(hits);
  };

  const list = useMemo(() => {
    let l = docs.slice();
    if (folder === "fav") l = l.filter((d) => d.favorite);
    else if (folder === "recent") l = l.filter((d) => d.lastOpenedAt).sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0)).slice(0, 12);
    else if (folder !== "all") l = l.filter((d) => d.folderId === folder);
    if (cat) l = l.filter((d) => d.category === cat);
    if (tag) l = l.filter((d) => d.tags.includes(tag));
    if (q.trim()) {
      const t = q.toLowerCase();
      l = l.filter((d) => d.name.toLowerCase().includes(t) || d.tags.some((x) => x.toLowerCase().includes(t)) || d.category.toLowerCase().includes(t) || (deep && contentHits?.has(d.id)));
    }
    if (folder !== "recent") {
      l.sort((a, b) =>
        sort === "name" ? a.name.localeCompare(b.name, "vi") :
        sort === "size" ? b.size - a.size :
        sort === "added" ? b.createdAt - a.createdAt :
        (b.lastOpenedAt ?? b.createdAt) - (a.lastOpenedAt ?? a.createdAt));
    }
    return l;
  }, [docs, folder, cat, tag, q, sort, deep, contentHits]);

  const upload = async (files: FileList | File[] | null) => {
    if (!files || !files.length) return;
    setBusy(true);
    const target = folder !== "all" && folder !== "fav" && folder !== "recent" ? folder : null;
    await addFiles(Array.from(files), target);
    setBusy(false);
  };

  return (
    <div
      className="content"
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}
    >
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">My Documents</div>
          <h1>Tài liệu của tôi</h1>
          <p className="lede">Giáo trình, slide, bài đọc và ảnh chụp bài giảng. Mở ra để đọc, tô sáng và viết ghi chú bằng Apple Pencil.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setNewFolder(true)}><FolderPlus size={18} /> Thư mục</button>
          <button className="btn primary" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? <span className="spinner" /> : <Upload size={18} />} Tải tài liệu lên
          </button>
          <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
        </div>
      </div>

      {drag && <div className="notice gold" style={{ marginBottom: 16 }}>Thả tệp vào đây để tải lên…</div>}

      <div className="row wrap" style={{ marginBottom: 14 }}>
        <div className="row grow" style={{ position: "relative", minWidth: 240 }}>
          <Search size={18} style={{ position: "absolute", left: 14, color: "var(--ink-mute)" }} />
          <input className="input" style={{ paddingLeft: 42 }} placeholder="Tìm theo tên, thẻ, danh mục…" value={q}
            onChange={(e) => { setQ(e.target.value); if (deep) runDeep(e.target.value); }} />
        </div>
        <label className="check-row" title="Tìm cả trong nội dung tài liệu">
          <input type="checkbox" checked={deep} onChange={(e) => { setDeep(e.target.checked); if (e.target.checked) runDeep(q); }} />
          Tìm trong nội dung
        </label>
        <select className="select" style={{ width: 190 }} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="opened">Mở gần đây</option>
          <option value="added">Mới thêm</option>
          <option value="name">Tên A–Z</option>
          <option value="size">Dung lượng</option>
        </select>
      </div>

      <div className="row wrap" style={{ marginBottom: 10 }}>
        <button className={`chip ${folder === "all" ? "on" : ""}`} onClick={() => setFolder("all")}>Tất cả · {docs.length}</button>
        <button className={`chip ${folder === "recent" ? "on" : ""}`} onClick={() => setFolder("recent")}>Mở gần đây</button>
        <button className={`chip ${folder === "fav" ? "on" : ""}`} onClick={() => setFolder("fav")}><Star size={14} /> Yêu thích</button>
        {folders.map((f) => (
          <button key={f.id} className={`chip ${folder === f.id ? "on" : ""}`} onClick={() => setFolder(f.id)}>
            <FolderIcon size={14} /> {f.name} · {docs.filter((d) => d.folderId === f.id).length}
          </button>
        ))}
      </div>
      {(categories.length > 0 || tags.length > 0) && (
        <div className="row wrap" style={{ marginBottom: 22 }}>
          {categories.length > 0 && (
            <select className="select" style={{ width: 200, minHeight: 36 }} value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">Mọi danh mục</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
          {tags.map((t) => (
            <button key={t} className={`chip ${tag === t ? "on" : ""}`} onClick={() => setTag(tag === t ? "" : t)}>#{t}</button>
          ))}
        </div>
      )}

      {docs.length === 0 ? (
        <Empty
          icon={<FileText size={34} />}
          title="Thư viện còn trống"
          text="Tải lên PDF, Word (.docx), PowerPoint (.pptx), ảnh chụp hoặc tệp .txt. Mọi thứ được lưu ngay trên iPad của bạn."
          action={<button className="btn primary" onClick={() => input.current?.click()}><Upload size={18} /> Tải tài liệu đầu tiên</button>}
        />
      ) : list.length === 0 ? (
        <Empty title="Không có tài liệu phù hợp" text="Thử bỏ bớt bộ lọc hoặc đổi từ khóa." />
      ) : (
        <div className="grid g4" style={{ gap: 22 }}>
          {list.map((d) => (
            <DocCard key={d.id} doc={d} onEdit={() => setEdit(d)} />
          ))}
        </div>
      )}

      <EditDocModal doc={edit} onClose={() => setEdit(null)} folders={folders} />
      <NewFolderModal open={newFolder} onClose={() => setNewFolder(false)} kind="doc" />
    </div>
  );
}

function DocCard({ doc, onEdit }: { doc: DocRecord; onEdit: () => void }) {
  const [menu, setMenu] = useState(false);
  const download = async () => {
    const f = await db.files.get(doc.id);
    if (!f) return;
    const url = URL.createObjectURL(f.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = doc.name + "." + (doc.type === "image" ? (f.blob.type.split("/")[1] || "png") : doc.type === "txt" ? "txt" : doc.type);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <div className="doc-card">
      <button className="btn icon small ghost fav-btn" style={{ background: "rgba(251,248,242,.9)" }}
        onClick={() => db.documents.update(doc.id, { favorite: !doc.favorite })} aria-label="Yêu thích">
        <Star size={16} fill={doc.favorite ? "var(--gold)" : "none"} color={doc.favorite ? "var(--gold)" : "var(--ink-mute)"} />
      </button>
      <Link href={`/documents/${doc.id}`}><DocThumb doc={doc} /></Link>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <Link href={`/documents/${doc.id}`} className="doc-meta grow">
          <div className="name">{doc.name}</div>
          <div className="tiny muted" style={{ marginTop: 3 }}>
            {doc.status === "processing" ? <span className="row" style={{ gap: 6 }}><span className="spinner" style={{ width: 12, height: 12 }} /> Đang xử lý…</span>
              : doc.status !== "ready" ? <span style={{ color: "#a35d44" }}><AlertCircle size={12} /> {doc.status === "unsupported" ? "Không xem trước được" : "Lỗi xử lý"}</span>
              : <>{doc.pageCount} trang · {fmtSize(doc.size)} · {timeAgo(doc.lastOpenedAt)}</>}
          </div>
          {(doc.category || doc.tags.length > 0) && (
            <div className="row wrap" style={{ gap: 4, marginTop: 6 }}>
              {doc.category && <span className="tag">{doc.category}</span>}
              {doc.tags.slice(0, 3).map((t) => <span key={t} className="tag">#{t}</span>)}
            </div>
          )}
        </Link>
        <div style={{ position: "relative" }}>
          <button className="btn icon small ghost" onClick={() => setMenu(!menu)} aria-label="Tùy chọn"><MoreHorizontal size={18} /></button>
          {menu && (
            <div className="card" style={{ position: "absolute", right: 0, top: 38, zIndex: 10, padding: 6, width: 200, boxShadow: "var(--shadow-l)" }} onMouseLeave={() => setMenu(false)}>
              <button className="btn ghost small" style={{ width: "100%", justifyContent: "flex-start" }} onClick={() => { setMenu(false); onEdit(); }}><Pencil size={15} /> Sửa thông tin</button>
              <button className="btn ghost small" style={{ width: "100%", justifyContent: "flex-start" }} onClick={() => { setMenu(false); download(); }}><Download size={15} /> Tải tệp gốc</button>
              <button className="btn ghost small danger" style={{ width: "100%", justifyContent: "flex-start", borderColor: "transparent" }}
                onClick={() => { setMenu(false); if (confirm(`Xóa “${doc.name}” cùng mọi ghi chú trên tài liệu này?`)) deleteDoc(doc.id); }}><Trash2 size={15} /> Xóa</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EditDocModal({ doc, onClose, folders }: { doc: DocRecord | null; onClose: () => void; folders: { id: string; name: string }[] }) {
  const [name, setName] = useState("");
  const [folderId, setFolderId] = useState<string>("");
  const [category, setCategory] = useState("");
  const [tags, setTags] = useState("");
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (doc && loadedFor !== doc.id) {
    setLoadedFor(doc.id);
    setName(doc.name);
    setFolderId(doc.folderId ?? "");
    setCategory(doc.category);
    setTags(doc.tags.join(", "));
  }
  const save = async () => {
    if (!doc) return;
    await db.documents.update(doc.id, {
      name: name.trim() || doc.name,
      folderId: folderId || null,
      category: category.trim(),
      tags: tags.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean),
      updatedAt: Date.now(),
    });
    setLoadedFor(null);
    onClose();
  };
  return (
    <Modal open={!!doc} onClose={() => { setLoadedFor(null); onClose(); }} title="Thông tin tài liệu"
      actions={<><button className="btn" onClick={() => { setLoadedFor(null); onClose(); }}>Hủy</button><button className="btn primary" onClick={save}>Lưu</button></>}>
      <div className="col" style={{ gap: 14 }}>
        <label className="field">Tên<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Thư mục
          <select className="select" value={folderId} onChange={(e) => setFolderId(e.target.value)}>
            <option value="">(Không có thư mục)</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
        <label className="field">Danh mục (ví dụ: Tài chính doanh nghiệp)<input className="input" value={category} onChange={(e) => setCategory(e.target.value)} /></label>
        <label className="field">Thẻ, cách nhau bằng dấu phẩy<input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="giữa kỳ, chương 3" /></label>
      </div>
    </Modal>
  );
}

