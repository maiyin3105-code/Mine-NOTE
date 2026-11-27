"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Send, Plus, GraduationCap, Copy, BookOpen, Library, Square, PanelLeft, Trash2, Route, Lightbulb, HelpCircle, Sparkles, FileText, X,
} from "lucide-react";
import { db, logActivity, uid } from "@/lib/db";
import { buildCorpus, forWire, rank, streamAI, AiError, type Selection, listSources } from "@/lib/ai";
import type { Chat, ChatMessage, ChunkRef, ExplainLevel } from "@/lib/types";
import { useSettings } from "@/lib/settings";
import Markdown from "@/components/Markdown";
import SourcePicker from "@/components/SourcePicker";
import AiBanner, { useAiStatus } from "@/components/AiBanner";
import { Modal, Seg, timeAgo } from "@/components/ui";
import { saveResource, saveToBooks } from "@/lib/save";

export default function TutorPage() {
  return <Suspense fallback={<div className="content"><span className="spinner" /></div>}><Tutor /></Suspense>;
}

function Tutor() {
  const params = useSearchParams();
  const { settings } = useSettings();
  const status = useAiStatus();
  const chats = useLiveQuery(() => db.chats.orderBy("updatedAt").reverse().toArray(), []) ?? [];
  const [chatId, setChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sel, setSel] = useState<Selection>({ docIds: [], notebookIds: [] });
  const [level, setLevel] = useState<ExplainLevel>(settings.aiLevel);
  const [lang, setLang] = useState(settings.aiLanguage);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<string | null>(null);
  const [pendingRefs, setPendingRefs] = useState<ChunkRef[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [side, setSide] = useState(true);
  const [cite, setCite] = useState<ChunkRef | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const inited = useRef(false);

  useEffect(() => { setLevel(settings.aiLevel); setLang(settings.aiLanguage); }, [settings.aiLevel, settings.aiLanguage]);
  useEffect(() => { if (window.innerWidth < 1024) setSide(false); }, []);

  // query params: ?doc=… &q=…
  useEffect(() => {
    if (inited.current) return;
    inited.current = true;
    const doc = params.get("doc");
    const nb = params.get("nb");
    const q = params.get("q");
    if (doc || nb) setSel({ docIds: doc ? [doc] : [], notebookIds: nb ? [nb] : [] });
    if (q) setInput(q);
  }, [params]);

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [messages.length, streaming === null]);

  const openChat = (c: Chat) => {
    setChatId(c.id);
    setMessages(c.messages);
    setLevel(c.level);
    setError(null);
    listSources({ docIds: c.sourceIds, notebookIds: c.sourceIds }).then((srcs) =>
      setSel({ docIds: srcs.filter((s) => s.kind === "doc").map((s) => s.id), notebookIds: srcs.filter((s) => s.kind === "notebook").map((s) => s.id) }));
    if (window.innerWidth < 1024) setSide(false);
  };
  const newChat = () => { setChatId(null); setMessages([]); setError(null); setInput(""); };

  const send = async (text?: string) => {
    const q = (text ?? input).trim();
    if (!q || streaming !== null) return;
    setError(null);
    setInput("");
    const userMsg: ChatMessage = { role: "user", content: q, at: Date.now() };
    const history = [...messages, userMsg];
    setMessages(history);
    setStreaming("");
    const chunks = await buildCorpus(sel);
    const recent = history.filter((m) => m.role === "user").slice(-3).map((m) => m.content).join(" ");
    const refs = rank(recent, chunks);
    setPendingRefs(refs);
    abort.current = new AbortController();
    let answer = "";
    try {
      answer = await streamAI("/api/ai/chat", {
        messages: history.map((m) => ({ role: m.role, content: m.content })),
        sources: forWire(refs), level, language: lang,
      }, setStreaming, abort.current.signal);
    } catch (e) {
      if ((e as Error).name === "AbortError") answer = (streamingRef.current || "") + "\n\n*(Đã dừng)*";
      else { setError((e as AiError).message); answer = streamingRef.current || ""; }
    }
    setStreaming(null);
    if (!answer.trim()) { setMessages(history); return; }
    const used = refs.filter((r) => answer.includes(`[${r.tag}`) || new RegExp(`\\b${r.tag}\\b`).test(answer));
    const ai: ChatMessage = { role: "assistant", content: answer, sources: used.map((r) => ({ ...r, text: r.text.slice(0, 700) })), at: Date.now() };
    const all = [...history, ai];
    setMessages(all);
    const id = chatId ?? uid();
    const now = Date.now();
    await db.chats.put({
      id, title: (chats.find((c) => c.id === id)?.title) ?? q.slice(0, 70), messages: all,
      sourceIds: [...sel.docIds, ...sel.notebookIds], level, createdAt: chats.find((c) => c.id === id)?.createdAt ?? now, updatedAt: now,
    });
    setChatId(id);
    logActivity("tutor", `Hỏi AI Tutor: “${q.slice(0, 60)}”`, id);
  };
  const streamingRef = useRef<string | null>(null);
  streamingRef.current = streaming;

  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };
  const noSources = sel.docIds.length + sel.notebookIds.length === 0;
  const lastAi = [...messages].reverse().find((m) => m.role === "assistant");

  return (
    <div className="chat-wrap">
      {side && (
        <aside className="chat-side open">
          <button className="btn primary" style={{ width: "100%", marginBottom: 16 }} onClick={newChat}><Plus size={18} /> Cuộc trò chuyện mới</button>
          <SourcePicker value={sel} onChange={setSel} compact />
          <div className="divider" />
          <div className="col" style={{ gap: 8 }}>
            <span className="eyebrow">Mức giải thích</span>
            <Seg value={level} onChange={setLevel} options={[{ value: "simple", label: "Đơn giản" }, { value: "standard", label: "Chuẩn" }, { value: "advanced", label: "Nâng cao" }]} />
            <span className="eyebrow" style={{ marginTop: 6 }}>Ngôn ngữ</span>
            <select className="select" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)}>
              <option value="vi">Tiếng Việt (giữ thuật ngữ tiếng Anh)</option>
              <option value="bilingual">Song ngữ Việt – Anh</option>
              <option value="en">English</option>
            </select>
          </div>
          <div className="divider" />
          <span className="eyebrow">Lịch sử</span>
          <div className="col" style={{ gap: 2, marginTop: 6 }}>
            {chats.length === 0 && <p className="small muted">Chưa có cuộc trò chuyện.</p>}
            {chats.map((c) => (
              <div key={c.id} className="check-row" style={{ background: c.id === chatId ? "var(--surface)" : undefined }} onClick={() => openChat(c)}>
                <span className="grow" style={{ overflow: "hidden" }}>
                  <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title}</span>
                  <span className="tiny muted">{timeAgo(c.updatedAt)}</span>
                </span>
                <button className="btn icon small ghost" onClick={(e) => { e.stopPropagation(); if (confirm("Xóa cuộc trò chuyện này?")) { db.chats.delete(c.id); if (c.id === chatId) newChat(); } }} aria-label="Xóa"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        </aside>
      )}

      <div className="chat-main">
        <div className="row" style={{ padding: "8px 16px", borderBottom: "1px solid var(--line)" }}>
          <button className={`btn icon small ${side ? "on" : "ghost"}`} onClick={() => setSide(!side)} aria-label="Bảng bên"><PanelLeft size={18} /></button>
          <span className="small soft grow">
            {noSources ? "Chưa chọn nguồn — AI sẽ trả lời bằng kiến thức chung và ghi rõ điều đó." : `Đang học từ ${sel.docIds.length} tài liệu, ${sel.notebookIds.length} sổ tay`}
          </span>
          {status?.configured && <span className="badge slate" title="Mô hình AI">{status.model}</span>}
        </div>
        <div className="chat-scroll" ref={scroller}>
          <div style={{ maxWidth: 780, margin: "0 auto" }}><AiBanner /></div>
          {messages.length === 0 && streaming === null && (
            <div className="msg fade-in" style={{ marginTop: 30 }}>
              <div className="row" style={{ marginBottom: 10, color: "var(--gold)" }}><GraduationCap size={30} /></div>
              <h1 style={{ marginBottom: 8 }}>Hôm nay mình học gì?</h1>
              <p className="soft" style={{ fontFamily: "var(--font-read)", fontSize: "1.08rem", marginTop: 0 }}>
                Chọn tài liệu hoặc sổ tay ở bên trái, rồi hỏi bất cứ điều gì. AI Tutor giải thích theo lộ trình
                <b> Hiểu → Ví dụ → Luyện tập → Phản hồi → Ôn tập</b>, trích dẫn đúng trang trong tài liệu của bạn.
              </p>
              <div className="grid g2" style={{ marginTop: 20, gap: 12 }}>
                {[
                  { icon: <Route size={18} />, t: "Dạy mình theo lộ trình", q: "Hãy dạy mình nội dung chính của tài liệu này theo lộ trình Hiểu → Ví dụ → Luyện tập → Phản hồi → Ôn tập. Bắt đầu với bước 1 và dừng lại hỏi mình đã hiểu chưa." },
                  { icon: <Lightbulb size={18} />, t: "Giải thích khái niệm khó nhất", q: "Khái niệm nào trong tài liệu này khó nhất? Giải thích thật dễ hiểu kèm một ví dụ thực tế." },
                  { icon: <HelpCircle size={18} />, t: "Kiểm tra mình 3 câu", q: "Hỏi mình 3 câu để kiểm tra mức độ hiểu bài. Hỏi từng câu một, chờ mình trả lời rồi chấm và giải thích." },
                  { icon: <Sparkles size={18} />, t: "Tóm tắt nhanh các ý chính", q: "Tóm tắt ngắn gọn các ý chính của tài liệu, kèm số trang." },
                ].map((s) => (
                  <button key={s.t} className="opt" style={{ marginTop: 0 }} onClick={() => send(s.q)} disabled={!status?.configured}>
                    <span className="k" style={{ color: "var(--gold)" }}>{s.icon}</span><span>{s.t}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <Message key={i} m={m} onCite={(tag) => setCite(m.sources?.find((s) => s.tag === tag) ?? null)}
              onCopy={() => { navigator.clipboard?.writeText(m.content); flash("Đã sao chép"); }}
              onBook={async () => { await saveToBooks(m.content, messages[i - 1]?.content.slice(0, 70) || "Giải thích của AI Tutor", m.sources); flash("Đã lưu thành trang mới trong sổ “AI Study Notes”"); }}
              onLib={async () => { const srcs = await listSources(sel); await saveResource("explanation", messages[i - 1]?.content.slice(0, 80) || "Giải thích", srcs, m.content); flash("Đã lưu vào Smart Library"); }}
            />
          ))}
          {streaming !== null && (
            <div className="msg ai">
              <div className="who"><GraduationCap size={16} color="var(--gold)" /> AI TUTOR {streaming === "" && <span className="spinner" style={{ width: 14, height: 14 }} />}</div>
              {streaming === "" ? <p className="muted small">Đang đọc {pendingRefs.length} đoạn trong tài liệu của bạn…</p> : <Markdown text={streaming} collapsible={false} />}
            </div>
          )}
          {error && <div className="msg"><div className="notice warn">{error}</div></div>}
          {lastAi && streaming === null && (
            <div className="msg row wrap" style={{ gap: 8 }}>
              <button className="chip" onClick={() => send("Giải thích lại đơn giản hơn, dùng ví dụ đời thường.")}>Đơn giản hơn</button>
              <button className="chip" onClick={() => send("Đi sâu hơn ở mức học thuật, nêu giả định và hạn chế.")}>Sâu hơn</button>
              <button className="chip" onClick={() => send("Cho mình thêm một ví dụ thực tế có số liệu.")}>Thêm ví dụ</button>
              <button className="chip" onClick={() => send("Cho mình 2 bài tập nhỏ để luyện phần này. Đợi mình trả lời rồi chấm.")}>Luyện tập</button>
              <button className="chip" onClick={() => send("Mình đã hiểu. Tóm tắt phần vừa học thành vài gạch đầu dòng để ôn tập, rồi chuyển sang phần tiếp theo.")}>Đã hiểu, tiếp tục</button>
            </div>
          )}
        </div>
        <div className="chat-input">
          <div className="box">
            <textarea rows={1} value={input} placeholder={status?.configured === false ? "AI chưa được cấu hình" : "Hỏi AI Tutor… (Enter để gửi, Shift+Enter xuống dòng)"}
              onChange={(e) => { setInput(e.target.value); e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 180) + "px"; }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
            {streaming !== null
              ? <button className="btn icon" onClick={() => abort.current?.abort()} aria-label="Dừng"><Square size={16} /></button>
              : <button className="btn icon primary" onClick={() => send()} disabled={!input.trim() || status?.configured === false} aria-label="Gửi"><Send size={18} /></button>}
          </div>
        </div>
      </div>

      <Modal open={!!cite} onClose={() => setCite(null)} title={cite ? `Nguồn ${cite.tag}` : ""}>
        {cite && (
          <>
            <div className="row" style={{ marginBottom: 10 }}>{cite.kind === "doc" ? <FileText size={18} color="var(--mocha)" /> : <BookOpen size={18} color="var(--slate)" />}<b>{cite.name}</b><span className="muted">· {cite.pageLabel}</span></div>
            <div className="prose" style={{ fontSize: 16, background: "var(--surface-2)", padding: 16, borderRadius: 10, whiteSpace: "pre-wrap", maxHeight: 320, overflow: "auto" }}>{cite.text}</div>
            <div className="modal-actions">
              <Link className="btn primary" href={cite.kind === "doc" ? `/documents/${cite.sourceId}?page=${cite.page}` : `/books/${cite.sourceId}`}>Mở {cite.kind === "doc" ? `tại ${cite.pageLabel}` : "sổ tay"}</Link>
            </div>
          </>
        )}
      </Modal>
      {toast && <div className="companion-toast" style={{ left: "50%", right: "auto", transform: "translateX(-50%)", bottom: 96 }}><span className="small">{toast}</span><button className="btn icon small ghost" onClick={() => setToast(null)}><X size={14} /></button></div>}
    </div>
  );
}

function Message({ m, onCite, onCopy, onBook, onLib }: { m: ChatMessage; onCite: (tag: string) => void; onCopy: () => void; onBook: () => void; onLib: () => void }) {
  const [showSrc, setShowSrc] = useState(false);
  if (m.role === "user") return <div className="msg user"><div className="bubble">{m.content}</div></div>;
  return (
    <div className="msg ai fade-in">
      <div className="who"><GraduationCap size={16} color="var(--gold)" /> AI TUTOR</div>
      <Markdown text={m.content} onCite={onCite} />
      <div className="row wrap" style={{ gap: 4, marginTop: 12 }}>
        <button className="btn small ghost" onClick={onCopy}><Copy size={15} /> Sao chép</button>
        <button className="btn small ghost" onClick={onBook}><BookOpen size={15} /> Lưu vào Sổ tay</button>
        <button className="btn small ghost" onClick={onLib}><Library size={15} /> Lưu vào Library</button>
        {!!m.sources?.length && <button className="btn small ghost" onClick={() => setShowSrc(!showSrc)}><FileText size={15} /> {m.sources.length} nguồn</button>}
      </div>
      {showSrc && (
        <div className="src-list">
          {m.sources!.map((s) => (
            <button key={s.tag} className="src-item" onClick={() => onCite(s.tag)}>
              <span className="cite" style={{ flexShrink: 0 }}>{s.tag}</span>
              <span><b>{s.name}</b> · {s.pageLabel}<br /><span className="muted">{s.text.slice(0, 140)}…</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
