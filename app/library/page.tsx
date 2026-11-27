"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { Search, Sparkles, FileText, BookOpen, Layers, Save, Library as LibIcon, Bookmark } from "lucide-react";
import { db } from "@/lib/db";
import { buildCorpus, forWire, jsonAI, listSources, streamAI, wholeCorpus, AiError, type Selection } from "@/lib/ai";
import { saveResource, saveToBooks } from "@/lib/save";
import { useSettings } from "@/lib/settings";
import type { ChunkRef, MindNode, ResourceKind } from "@/lib/types";
import SourcePicker from "@/components/SourcePicker";
import Markdown from "@/components/Markdown";
import MindMap, { mindmapToMarkdown } from "@/components/MindMap";
import AiBanner, { useAiStatus } from "@/components/AiBanner";
import { timeAgo } from "@/components/ui";
import { KIND_INFO } from "@/components/kinds";

type Filter = "all" | "docs" | "books" | "ai" | "cards" | "mindmap" | "formulas" | "definitions" | "bookmarked";

export default function LibraryPage() {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const docs = useLiveQuery(() => db.documents.toArray(), []) ?? [];
  const books = useLiveQuery(() => db.notebooks.toArray(), []) ?? [];
  const resources = useLiveQuery(() => db.resources.orderBy("createdAt").reverse().toArray(), []) ?? [];
  const decks = useLiveQuery(() => db.decks.toArray(), []) ?? [];
  const cards = useLiveQuery(() => db.cards.toArray(), []) ?? [];
  const [contentHits, setContentHits] = useState<{ docs: Map<string, number>; pages: Map<string, { nb: string; title: string }> }>({ docs: new Map(), pages: new Map() });

  const search = async (term: string) => {
    setQ(term);
    const t = term.trim().toLowerCase();
    const d = new Map<string, number>();
    const p = new Map<string, { nb: string; title: string }>();
    if (t.length >= 2) {
      await db.docPages.each((pg) => { if (!d.has(pg.docId) && pg.text.toLowerCase().includes(t)) d.set(pg.docId, pg.index); });
      await db.pages.each((pg) => { if (pg.text.toLowerCase().includes(t) || pg.title.toLowerCase().includes(t)) p.set(pg.id, { nb: pg.notebookId, title: pg.title }); });
    }
    setContentHits({ docs: d, pages: p });
  };

  const t = q.trim().toLowerCase();
  const fDocs = docs.filter((d) => !t || d.name.toLowerCase().includes(t) || d.tags.some((x) => x.toLowerCase().includes(t)) || contentHits.docs.has(d.id));
  const fBooks = books.filter((b) => !t || b.title.toLowerCase().includes(t) || [...contentHits.pages.values()].some((p) => p.nb === b.id));
  const fRes = resources.filter((r) => !t || r.title.toLowerCase().includes(t) || (r.markdown ?? "").toLowerCase().includes(t) || (r.mindmap && JSON.stringify(r.mindmap).toLowerCase().includes(t)));
  const fCards = cards.filter((c) => t && (c.front.toLowerCase().includes(t) || c.back.toLowerCase().includes(t)));
  const fDecks = decks.filter((d) => !t || d.title.toLowerCase().includes(t) || fCards.some((c) => c.deckId === d.id));
  const bookmarkedDocs = docs.filter((d) => d.bookmarks.length);

  const show = (f: Filter) => filter === "all" || filter === f;
  const resFor = (f: Filter) => fRes.filter((r) =>
    f === "ai" ? true : f === "mindmap" ? r.kind === "mindmap" || r.kind === "relationships" : f === "formulas" ? r.kind === "formulas" : f === "definitions" ? r.kind === "definitions" || r.kind === "terminology" || r.kind === "keyconcepts" : f === "bookmarked" ? r.bookmarked : true);

  return (
    <div className="content">
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">Smart Library</div>
          <h1>Thư viện tri thức</h1>
          <p className="lede">Mọi thứ bạn đã học ở một nơi: tài liệu gốc, sổ tay, tóm tắt AI, sơ đồ tư duy, công thức và flashcard. Tìm một lần, thấy tất cả.</p>
        </div>
      </div>

      <Generator />

      <div className="row" style={{ position: "relative", margin: "28px 0 12px" }}>
        <Search size={18} style={{ position: "absolute", left: 14, color: "var(--ink-mute)" }} />
        <input className="input" style={{ paddingLeft: 42, minHeight: 50, fontSize: 17 }} placeholder="Tìm trong toàn bộ thư viện: tài liệu, ghi chép, tóm tắt, flashcard…" value={q} onChange={(e) => search(e.target.value)} />
      </div>
      <div className="row wrap" style={{ marginBottom: 22 }}>
        {([["all", "Tất cả"], ["docs", "Tài liệu"], ["books", "Sổ tay"], ["ai", "Tài liệu AI"], ["cards", "Flashcard"], ["mindmap", "Sơ đồ"], ["formulas", "Công thức"], ["definitions", "Định nghĩa"], ["bookmarked", "Đã đánh dấu"]] as [Filter, string][]).map(([k, l]) => (
          <button key={k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>

      {(filter !== "docs" && filter !== "books" && filter !== "cards") && (
        <Section title={filter === "all" ? "Tài liệu học do AI tạo" : "Kết quả"} icon={<Sparkles size={18} color="var(--gold)" />}>
          {resFor(filter === "all" ? "ai" : filter).length === 0 ? <p className="soft small">Chưa có mục nào.</p> : (
            <div className="grid g3">
              {resFor(filter === "all" ? "ai" : filter).map((r) => (
                <Link key={r.id} href={`/library/${r.id}`} className="card" style={{ display: "block" }}>
                  <div className="row between"><span className="badge gold">{KIND_INFO[r.kind]?.icon} {KIND_INFO[r.kind]?.label}</span>{r.bookmarked && <Bookmark size={15} fill="var(--gold)" color="var(--gold)" />}</div>
                  <h3 style={{ margin: "10px 0 6px", fontSize: "1.12rem" }}>{r.title}</h3>
                  <div className="tiny muted">{r.sources.map((s) => s.name).join(", ").slice(0, 80) || "—"} · {timeAgo(r.createdAt)}</div>
                </Link>
              ))}
            </div>
          )}
          {filter === "bookmarked" && bookmarkedDocs.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div className="eyebrow" style={{ marginBottom: 8 }}>Dấu trang trong tài liệu</div>
              {bookmarkedDocs.map((d) => d.bookmarks.map((b) => (
                <Link key={d.id + b} href={`/documents/${d.id}?page=${b}`} className="list-row"><Bookmark size={15} color="var(--gold)" /><span className="title grow">{d.name}</span><span className="tiny muted">trang {b + 1}</span></Link>
              )))}
            </div>
          )}
        </Section>
      )}

      {show("docs") && (
        <Section title="Tài liệu" icon={<FileText size={18} color="var(--mocha)" />}>
          {fDocs.length === 0 ? <p className="soft small">Không có tài liệu{t ? " khớp" : ""}.</p> : fDocs.slice(0, filter === "docs" ? 200 : 8).map((d) => (
            <Link key={d.id} href={`/documents/${d.id}${contentHits.docs.has(d.id) ? `?page=${contentHits.docs.get(d.id)}` : ""}`} className="list-row">
              <FileText size={17} color="var(--mocha)" /><span className="title grow">{d.name}</span>
              {contentHits.docs.has(d.id) && <span className="badge slate">khớp ở trang {contentHits.docs.get(d.id)! + 1}</span>}
              <span className="tiny muted">{d.pageCount} trang</span>
            </Link>
          ))}
        </Section>
      )}
      {show("books") && (
        <Section title="Sổ tay" icon={<BookOpen size={18} color="var(--slate)" />}>
          {fBooks.length === 0 ? <p className="soft small">Không có sổ tay{t ? " khớp" : ""}.</p> : fBooks.slice(0, filter === "books" ? 200 : 8).map((b) => {
            const hit = [...contentHits.pages.values()].find((p) => p.nb === b.id);
            return (
              <Link key={b.id} href={`/books/${b.id}`} className="list-row">
                <BookOpen size={17} color="var(--slate)" /><span className="title grow">{b.title}</span>
                {hit && <span className="badge slate">khớp: {hit.title}</span>}
                <span className="tiny muted">{timeAgo(b.updatedAt)}</span>
              </Link>
            );
          })}
        </Section>
      )}
      {show("cards") && (
        <Section title="Flashcard" icon={<Layers size={18} color="var(--gold)" />}>
          {fDecks.length === 0 ? <p className="soft small">Không có bộ thẻ{t ? " khớp" : ""}.</p> : fDecks.map((d) => (
            <Link key={d.id} href="/practice?tab=cards" className="list-row"><Layers size={17} color="var(--gold)" /><span className="title grow">{d.title}</span><span className="tiny muted">{cards.filter((c) => c.deckId === d.id).length} thẻ</span></Link>
          ))}
          {fCards.slice(0, 8).map((c) => (
            <div key={c.id} className="list-row" style={{ paddingLeft: 42 }}><span className="small grow"><b>{c.front}</b> — <span className="soft">{c.back.slice(0, 120)}</span></span></div>
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card pad-l" style={{ marginBottom: 18 }}>
      <div className="card-title">{icon} {title}</div>
      {children}
    </section>
  );
}

const GEN_KINDS: ResourceKind[] = ["summary", "keyconcepts", "definitions", "comparison", "formulas", "mindmap", "revision", "terminology", "relationships", "examsheet"];

function Generator() {
  const { settings } = useSettings();
  const ai = useAiStatus();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<Selection>({ docIds: [], notebookIds: [] });
  const [kind, setKind] = useState<ResourceKind>("summary");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [focus, setFocus] = useState("");
  const [out, setOut] = useState<string | null>(null);
  const [mind, setMind] = useState<MindNode | null>(null);
  const [refs, setRefs] = useState<ChunkRef[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const singleDoc = sel.docIds.length === 1 && sel.notebookIds.length === 0;
  const title = useMemo(() => KIND_INFO[kind].label, [kind]);

  const run = async () => {
    setErr(null); setNote(null); setOut(null); setMind(null); setSaved(null); setBusy(true);
    try {
      const range = singleDoc && from ? { from: Number(from) || 1, to: Number(to) || 9999 } : undefined;
      const chunks = await buildCorpus(sel, range);
      if (!chunks.length) throw new AiError("empty", "Nguồn đã chọn chưa có chữ để đọc (ảnh quét cần chạy OCR trong trình đọc).");
      const whole = wholeCorpus(chunks);
      if (whole.truncated) setNote(`Nội dung dài nên AI chỉ đọc phần đầu (~${Math.round(whole.usedChars / 1000)}k ký tự, đến ${whole.refs[whole.refs.length - 1].pageLabel}). Hãy chọn khoảng trang để làm từng phần.`);
      setRefs(whole.refs);
      const srcs = await listSources(sel);
      const name = srcs.map((s) => s.name).join(", ").slice(0, 60);
      if (kind === "mindmap") {
        const m = await jsonAI<MindNode>({ task: "mindmap", sources: forWire(whole.refs), focus, language: settings.aiLanguage, level: settings.aiLevel });
        setMind(m);
      } else {
        await streamAI("/api/ai/generate", { kind, title: `${title}: ${name}`, sources: forWire(whole.refs), focus, language: settings.aiLanguage, level: settings.aiLevel }, setOut);
      }
    } catch (e) { setErr((e as AiError).message); }
    setBusy(false);
  };

  const save = async (where: "lib" | "book") => {
    const srcs = await listSources(sel);
    const t = `${title}: ${srcs.map((s) => s.name).join(", ").slice(0, 60)}`;
    if (where === "lib") { const id = await saveResource(kind, t, srcs, out ?? undefined, mind ?? undefined); setSaved(`/library/${id}`); }
    else { const r = await saveToBooks(mind ? `# ${t}\n\n${mindmapToMarkdown(mind)}` : out ?? "", t, refs); setSaved(`/books/${r.notebookId}`); }
  };

  if (!open) {
    return (
      <div className="card pad-l row wrap" style={{ gap: 18 }}>
        <div className="grow">
          <div className="card-title" style={{ marginBottom: 4 }}><Sparkles size={20} color="var(--gold)" /> Biến tài liệu thành tài liệu học</div>
          <p className="soft" style={{ margin: 0 }}>Tóm tắt chương, khái niệm chính, định nghĩa, bảng so sánh, công thức, sơ đồ tư duy, đề cương ôn thi… Không bao giờ ghi đè lên ghi chú gốc của bạn.</p>
        </div>
        <button className="btn gold" onClick={() => setOpen(true)}><Sparkles size={17} /> Bắt đầu</button>
      </div>
    );
  }
  return (
    <div className="card pad-l">
      <div className="row between"><div className="card-title"><Sparkles size={20} color="var(--gold)" /> Tạo tài liệu học bằng AI</div><button className="btn ghost small" onClick={() => setOpen(false)}>Thu gọn</button></div>
      <AiBanner />
      <div className="grid split-grid" style={{ gap: 22 }}>
        <div className="col" style={{ gap: 14 }}>
          <SourcePicker value={sel} onChange={setSel} compact />
          {singleDoc && (
            <div className="row" style={{ gap: 8 }}>
              <label className="field grow">Từ trang<input className="input" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="1" /></label>
              <label className="field grow">Đến trang<input className="input" inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} placeholder="cuối" /></label>
            </div>
          )}
          <label className="field">Tập trung vào (không bắt buộc)<input className="input" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="VD: rủi ro tín dụng" /></label>
        </div>
        <div>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Loại tài liệu</div>
          <div className="grid g2" style={{ gap: 8 }}>
            {GEN_KINDS.map((k) => (
              <button key={k} className={`opt ${kind === k ? "sel" : ""}`} style={{ marginTop: 0, minHeight: 48 }} onClick={() => setKind(k)}>
                <span style={{ color: "var(--gold)" }}>{KIND_INFO[k].icon}</span>{KIND_INFO[k].label}
              </button>
            ))}
          </div>
          <button className="btn primary" style={{ width: "100%", marginTop: 14 }} disabled={busy || !ai?.configured || sel.docIds.length + sel.notebookIds.length === 0} onClick={run}>
            {busy ? <><span className="spinner" /> Đang tạo…</> : <><Sparkles size={17} /> Tạo {KIND_INFO[kind].label.toLowerCase()}</>}
          </button>
        </div>
      </div>
      {err && <div className="notice warn" style={{ marginTop: 16 }}>{err}</div>}
      {note && <div className="notice" style={{ marginTop: 16 }}>{note}</div>}
      {(out || mind) && (
        <div style={{ marginTop: 22 }}>
          <div className="divider" />
          {mind ? <MindMap root={mind} /> : <Markdown text={out!} onCite={(tag) => { const r = refs.find((x) => x.tag === tag); if (r) window.open(r.kind === "doc" ? `/documents/${r.sourceId}?page=${r.page}` : `/books/${r.sourceId}`, "_self"); }} />}
          {!busy && (
            <div className="row wrap" style={{ marginTop: 18 }}>
              <button className="btn primary" onClick={() => save("lib")}><LibIcon size={16} /> Lưu vào Smart Library</button>
              <button className="btn" onClick={() => save("book")}><Save size={16} /> Lưu thành trang trong Sổ tay</button>
              {saved && <Link href={saved} className="small" style={{ color: "var(--mocha)", fontWeight: 600 }}>Đã lưu — mở →</Link>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
