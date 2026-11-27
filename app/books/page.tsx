"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Search, Star, Folder as FolderIcon, FolderPlus, MoreHorizontal, Copy, Trash2, Pencil, BookOpen } from "lucide-react";
import { useSettings } from "@/lib/settings";
import { db } from "@/lib/db";
import { COVERS, TEMPLATES, createNotebook, deleteNotebook, duplicateNotebook } from "@/lib/notebooks";
import type { Notebook, TemplateKind } from "@/lib/types";
import { Empty, Modal, timeAgo } from "@/components/ui";
import { Cover, NewFolderModal } from "@/components/shared";

export default function BooksPage() {
  const router = useRouter();
  const books = useLiveQuery(() => db.notebooks.toArray(), []) ?? [];
  const folders = useLiveQuery(() => db.folders.where("kind").equals("book").sortBy("name"), []) ?? [];
  const counts = useLiveQuery(async () => {
    const m: Record<string, number> = {};
    await db.pages.each((p) => (m[p.notebookId] = (m[p.notebookId] ?? 0) + 1));
    return m;
  }, []) ?? {};
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Set<string> | null>(null);
  const [folder, setFolder] = useState<string>("all");
  const [sort, setSort] = useState<"opened" | "name" | "created">("opened");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Notebook | null>(null);
  const [newFolder, setNewFolder] = useState(false);

  const search = async (term: string) => {
    setQ(term);
    if (!term.trim()) { setHits(null); return; }
    const t = term.toLowerCase();
    const s = new Set<string>();
    await db.pages.each((p) => { if (p.text.toLowerCase().includes(t) || p.title.toLowerCase().includes(t)) s.add(p.notebookId); });
    setHits(s);
  };

  const list = useMemo(() => {
    let l = books.slice();
    if (folder === "fav") l = l.filter((b) => b.favorite);
    else if (folder !== "all") l = l.filter((b) => b.folderId === folder);
    if (q.trim()) {
      const t = q.toLowerCase();
      l = l.filter((b) => b.title.toLowerCase().includes(t) || b.category.toLowerCase().includes(t) || hits?.has(b.id));
    }
    l.sort((a, b) => sort === "name" ? a.title.localeCompare(b.title, "vi") : sort === "created" ? b.createdAt - a.createdAt : (b.lastOpenedAt ?? b.updatedAt) - (a.lastOpenedAt ?? a.updatedAt));
    return l;
  }, [books, folder, q, hits, sort]);

  return (
    <div className="content">
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">My Books</div>
          <h1>Sổ tay của tôi</h1>
          <p className="lede">Sổ tay số của riêng bạn: gõ phím hoặc viết tay bằng Apple Pencil, với các mẫu trang nhẹ nhàng cho những buổi học dài.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setNewFolder(true)}><FolderPlus size={18} /> Thư mục</button>
          <button className="btn primary" onClick={() => setCreating(true)}><Plus size={18} /> Sổ tay mới</button>
        </div>
      </div>

      <div className="row wrap" style={{ marginBottom: 14 }}>
        <div className="row grow" style={{ position: "relative", minWidth: 240 }}>
          <Search size={18} style={{ position: "absolute", left: 14, color: "var(--ink-mute)" }} />
          <input className="input" style={{ paddingLeft: 42 }} placeholder="Tìm sổ tay hoặc nội dung ghi chép…" value={q} onChange={(e) => search(e.target.value)} />
        </div>
        <select className="select" style={{ width: 180 }} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="opened">Mở gần đây</option><option value="created">Mới tạo</option><option value="name">Tên A–Z</option>
        </select>
      </div>
      <div className="row wrap" style={{ marginBottom: 24 }}>
        <button className={`chip ${folder === "all" ? "on" : ""}`} onClick={() => setFolder("all")}>Tất cả · {books.length}</button>
        <button className={`chip ${folder === "fav" ? "on" : ""}`} onClick={() => setFolder("fav")}><Star size={14} /> Yêu thích</button>
        {folders.map((f) => (
          <button key={f.id} className={`chip ${folder === f.id ? "on" : ""}`} onClick={() => setFolder(f.id)}><FolderIcon size={14} /> {f.name}</button>
        ))}
      </div>

      {books.length === 0 ? (
        <Empty icon={<BookOpen size={34} />} title="Chưa có sổ tay nào" text="Tạo sổ tay đầu tiên cho một môn học, chọn bìa và mẫu trang bạn thích."
          action={<button className="btn primary" onClick={() => setCreating(true)}><Plus size={18} /> Tạo sổ tay</button>} />
      ) : list.length === 0 ? (
        <Empty title="Không tìm thấy sổ tay phù hợp" />
      ) : (
        <div className="grid g4" style={{ gap: 26 }}>
          {list.map((b) => (
            <div key={b.id} className="doc-card">
              <button className="btn icon small ghost fav-btn" style={{ background: "rgba(251,248,242,.85)" }} onClick={() => db.notebooks.update(b.id, { favorite: !b.favorite })} aria-label="Yêu thích">
                <Star size={16} fill={b.favorite ? "var(--gold)" : "none"} color={b.favorite ? "var(--gold)" : "var(--ink-mute)"} />
              </button>
              <Link href={`/books/${b.id}`}><Cover nb={b} /></Link>
              <div className="row" style={{ alignItems: "flex-start" }}>
                <Link href={`/books/${b.id}`} className="grow">
                  <div style={{ fontWeight: 500 }}>{b.title}</div>
                  <div className="tiny muted">{counts[b.id] ?? 0} trang · {timeAgo(b.lastOpenedAt ?? b.updatedAt)}</div>
                  {b.category && <span className="tag" style={{ marginTop: 4 }}>{b.category}</span>}
                </Link>
                <BookMenu onEdit={() => setEditing(b)} onDup={() => duplicateNotebook(b)} onDelete={() => { if (confirm(`Xóa sổ tay “${b.title}” và toàn bộ trang?`)) deleteNotebook(b.id); }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <NotebookModal open={creating} onClose={() => setCreating(false)} folders={folders}
        onSave={async (v) => { const nb = await createNotebook(v); setCreating(false); router.push(`/books/${nb.id}`); }} />
      <NotebookModal open={!!editing} initial={editing ?? undefined} onClose={() => setEditing(null)} folders={folders}
        onSave={async (v) => { if (editing) await db.notebooks.update(editing.id, { title: v.title, cover: v.cover, folderId: v.folderId, category: v.category, template: v.template, updatedAt: Date.now() }); setEditing(null); }} />
      <NewFolderModal open={newFolder} onClose={() => setNewFolder(false)} kind="book" />
    </div>
  );
}

function BookMenu({ onEdit, onDup, onDelete }: { onEdit: () => void; onDup: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <button className="btn icon small ghost" onClick={() => setOpen(!open)} aria-label="Tùy chọn"><MoreHorizontal size={18} /></button>
      {open && (
        <div className="card" style={{ position: "absolute", right: 0, top: 38, zIndex: 10, padding: 6, width: 190, boxShadow: "var(--shadow-l)" }} onMouseLeave={() => setOpen(false)}>
          <button className="btn ghost small" style={{ width: "100%", justifyContent: "flex-start" }} onClick={() => { setOpen(false); onEdit(); }}><Pencil size={15} /> Đổi tên & bìa</button>
          <button className="btn ghost small" style={{ width: "100%", justifyContent: "flex-start" }} onClick={() => { setOpen(false); onDup(); }}><Copy size={15} /> Nhân bản</button>
          <button className="btn ghost small danger" style={{ width: "100%", justifyContent: "flex-start", borderColor: "transparent" }} onClick={() => { setOpen(false); onDelete(); }}><Trash2 size={15} /> Xóa</button>
        </div>
      )}
    </div>
  );
}

type NbForm = { title: string; cover: string; template: TemplateKind; folderId: string | null; category: string };

function NotebookModal({ open, onClose, onSave, initial, folders }: { open: boolean; onClose: () => void; onSave: (v: NbForm) => void; initial?: Notebook; folders: { id: string; name: string }[] }) {
  const { settings } = useSettings();
  const blank = (): NbForm => ({ title: "", cover: settings.defaultCover, template: settings.defaultTemplate, folderId: null, category: "" });
  const [f, setF] = useState<NbForm>(blank);
  const [key, setKey] = useState<string | null>(null);
  const k = open ? (initial?.id ?? "new") : null;
  if (k !== key) {
    setKey(k);
    if (open) setF(initial ? { title: initial.title, cover: initial.cover, template: initial.template, folderId: initial.folderId, category: initial.category } : blank());
  }
  return (
    <Modal open={open} onClose={onClose} title={initial ? "Sửa sổ tay" : "Sổ tay mới"} wide
      actions={<><button className="btn" onClick={onClose}>Hủy</button><button className="btn primary" onClick={() => onSave(f)}>{initial ? "Lưu" : "Tạo sổ tay"}</button></>}>
      <div className="grid" style={{ gridTemplateColumns: "150px 1fr", gap: 22, alignItems: "start" }}>
        <Cover nb={{ title: f.title || "Tên sổ tay", cover: f.cover }} />
        <div className="col" style={{ gap: 14 }}>
          <label className="field">Tên sổ tay<input className="input" autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Ví dụ: Tài chính doanh nghiệp" /></label>
          <div className="field">Bìa
            <div className="row wrap" style={{ gap: 8 }}>
              {COVERS.map((c) => (
                <button key={c.id} title={c.name} onClick={() => setF({ ...f, cover: c.id })}
                  style={{ width: 38, height: 50, borderRadius: "3px 8px 8px 3px", background: c.bg, border: f.cover === c.id ? "2px solid var(--ink)" : "1px solid var(--line)", cursor: "pointer" }} />
              ))}
              <label title="Chọn màu bìa riêng" style={{ width: 38, height: 50, borderRadius: "3px 8px 8px 3px", border: f.cover.startsWith("custom:") ? "2px solid var(--ink)" : "1px dashed var(--line-strong)", cursor: "pointer", position: "relative", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: f.cover.startsWith("custom:") ? f.cover.slice(7) : "conic-gradient(#c98f9a, #c5a66d, #8e9b80, #5f7a88, #8a7aa8, #c98f9a)" }}>
                <input type="color" value={f.cover.startsWith("custom:") ? f.cover.slice(7) : "#7a5c8a"} onChange={(e) => setF({ ...f, cover: `custom:${e.target.value}` })} style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }} aria-label="Màu bìa riêng" />
              </label>
            </div>
          </div>
          <div className="field">Mẫu trang mặc định
            <div className="grid g3" style={{ gap: 8 }}>
              {TEMPLATES.map((t) => (
                <button key={t.id} className={`opt ${f.template === t.id ? "sel" : ""}`} style={{ minHeight: 50, padding: "8px 12px", marginTop: 0, flexDirection: "column", alignItems: "flex-start", gap: 0 }} onClick={() => setF({ ...f, template: t.id })}>
                  <b style={{ fontSize: ".88rem" }}>{t.name}</b><span className="tiny muted">{t.desc}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid g2" style={{ gap: 12 }}>
            <label className="field">Thư mục
              <select className="select" value={f.folderId ?? ""} onChange={(e) => setF({ ...f, folderId: e.target.value || null })}>
                <option value="">(Không có)</option>
                {folders.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <label className="field">Danh mục<input className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="Môn học" /></label>
          </div>
        </div>
      </div>
    </Modal>
  );
}
