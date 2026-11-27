"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { Sparkles, Layers, ListChecks, Target, Plus, Trash2, Play, Pencil, RotateCcw, CheckCircle2, AlertTriangle, Brain } from "lucide-react";
import { db, logActivity, uid } from "@/lib/db";
import { buildCorpus, forWire, jsonAI, listSources, rank, wholeCorpus, AiError, type Selection } from "@/lib/ai";
import { conceptStats, TYPE_LABEL } from "@/lib/practice";
import { isMastered, newCard } from "@/lib/srs";
import { useSettings } from "@/lib/settings";
import type { Deck, Flashcard, Quiz, QuizItem } from "@/lib/types";
import QuizRunner from "@/components/QuizRunner";
import FlashcardStudy from "@/components/FlashcardStudy";
import SourcePicker from "@/components/SourcePicker";
import AiBanner, { useAiStatus } from "@/components/AiBanner";
import { Empty, Modal, timeAgo } from "@/components/ui";

type Tab = "overview" | "quiz" | "cards" | "mistakes";

export default function PracticePage() {
  return <Suspense fallback={<div className="content"><span className="spinner" /></div>}><Practice /></Suspense>;
}

const PRESETS = [
  { id: "quick", name: "Câu hỏi nhanh", types: ["mcq", "tf", "fill"], count: 8 },
  { id: "chapter", name: "Bài kiểm tra chương", types: ["mcq", "tf", "fill", "short", "matching"], count: 10 },
  { id: "calc", name: "Bài tập tính toán", types: ["calculation"], count: 5 },
  { id: "case", name: "Tình huống (case study)", types: ["case", "short"], count: 4 },
  { id: "full", name: "Đề luyện tổng hợp", types: ["mcq", "tf", "fill", "short", "matching", "calculation", "case"], count: 16 },
];

function Practice() {
  const params = useSearchParams();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "overview");
  const [running, setRunning] = useState<Quiz | null>(null);
  const [studying, setStudying] = useState<{ cards: Flashcard[]; title: string } | null>(null);
  const attempts = useLiveQuery(() => db.attempts.toArray(), []) ?? [];
  const cards = useLiveQuery(() => db.cards.toArray(), []) ?? [];
  const stats = useMemo(() => conceptStats(attempts), [attempts]);
  const due = cards.filter((c) => c.due <= Date.now());

  useEffect(() => { const t = params.get("tab") as Tab; if (t) setTab(t); }, [params]);
  useEffect(() => {
    if (params.get("study") === "due") {
      db.cards.where("due").belowOrEqual(Date.now()).toArray().then((c) => c.length && setStudying({ cards: c, title: "Thẻ đến hạn" }));
    }
  }, [params]);

  if (running) return <div className="content" style={{ paddingTop: 24 }}><QuizRunner quiz={running} onExit={() => setRunning(null)} /></div>;
  if (studying) return <div className="content" style={{ paddingTop: 24 }}><FlashcardStudy cards={studying.cards} title={studying.title} onExit={() => setStudying(null)} /></div>;

  const go = (t: Tab) => { setTab(t); router.replace(`/practice?tab=${t}`); };
  return (
    <div className="content">
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">Study & Practice Lab</div>
          <h1>Luyện tập</h1>
          <p className="lede">Học chủ động: làm bài từ chính tài liệu của bạn, nhận giải thích cho từng câu, và ôn lại đúng lúc với lặp lại ngắt quãng.</p>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === "overview" ? "on" : ""} onClick={() => go("overview")}>Tổng quan</button>
        <button className={tab === "quiz" ? "on" : ""} onClick={() => go("quiz")}>Quiz & bài tập</button>
        <button className={tab === "cards" ? "on" : ""} onClick={() => go("cards")}>Flashcard {due.length > 0 && <span className="badge gold" style={{ marginLeft: 6 }}>{due.length}</span>}</button>
        <button className={tab === "mistakes" ? "on" : ""} onClick={() => go("mistakes")}>Ôn câu sai</button>
      </div>
      {tab === "overview" && <Overview stats={stats} due={due} cards={cards} onStudy={(c, t) => setStudying({ cards: c, title: t })} onQuiz={setRunning} go={go} />}
      {tab === "quiz" && <QuizTab onRun={setRunning} />}
      {tab === "cards" && <CardsTab onStudy={(c, t) => setStudying({ cards: c, title: t })} />}
      {tab === "mistakes" && <MistakesTab onRun={setRunning} />}
    </div>
  );
}

// ---------------- Overview ----------------
function Overview({ stats, due, cards, onStudy, onQuiz, go }: {
  stats: ReturnType<typeof conceptStats>; due: Flashcard[]; cards: Flashcard[];
  onStudy: (c: Flashcard[], t: string) => void; onQuiz: (q: Quiz) => void; go: (t: Tab) => void;
}) {
  const { settings } = useSettings();
  const ai = useAiStatus();
  const weak = stats.filter((s) => s.status === "weak");
  const mastered = stats.filter((s) => s.status === "mastered");
  const results = useLiveQuery(() => db.results.orderBy("at").reverse().limit(6).toArray(), []) ?? [];
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const practiceWeak = async () => {
    setErr(null); setBusy(true);
    try {
      // use the sources of the quizzes where these concepts came from
      const ids = new Set<string>();
      const qs = await db.quizzes.toArray();
      qs.forEach((q) => q.items.some((it) => weak.some((w) => w.concept === it.concept)) && q.sources.forEach((s) => ids.add(`${s.kind}:${s.id}`)));
      const sel: Selection = { docIds: [...ids].filter((x) => x.startsWith("doc:")).map((x) => x.slice(4)), notebookIds: [...ids].filter((x) => x.startsWith("notebook:")).map((x) => x.slice(9)) };
      const refs = rank(weak.map((w) => w.concept).join(" "), await buildCorpus(sel), { k: 16 });
      const data = await jsonAI<{ title: string; items: QuizItem[] }>({ task: "quiz", sources: forWire(refs), count: Math.min(10, weak.length * 2 + 2), types: ["mcq", "tf", "fill", "short", "calculation"], weak: weak.map((w) => w.concept), language: settings.aiLanguage, level: settings.aiLevel });
      const quiz: Quiz = { id: uid(), title: "Luyện điểm yếu", kind: "Weak topics", items: data.items, sources: await listSources(sel), createdAt: Date.now() };
      await db.quizzes.add(quiz);
      onQuiz(quiz);
    } catch (e) { setErr((e as AiError).message); }
    setBusy(false);
  };

  return (
    <div className="grid g2" style={{ alignItems: "start" }}>
      <div className="card pad-l">
        <div className="card-title"><Layers size={20} color="var(--gold)" /> Ôn tập hôm nay</div>
        {cards.length === 0 ? (
          <p className="soft">Chưa có flashcard. Tạo bộ thẻ từ tài liệu hoặc tự viết thẻ.</p>
        ) : due.length ? (
          <>
            <div className="stat"><span className="n">{due.length}</span><span className="l">thẻ đến hạn ôn</span></div>
            <button className="btn primary" style={{ marginTop: 14 }} onClick={() => onStudy(due, "Thẻ đến hạn")}><Play size={16} /> Ôn ngay</button>
          </>
        ) : (
          <p className="soft">Không có thẻ đến hạn. Lần ôn tiếp theo: {new Date(Math.min(...cards.map((c) => c.due))).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short" })}.</p>
        )}
        <div className="divider" />
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn" onClick={() => go("quiz")}><Sparkles size={16} /> Tạo quiz mới</button>
          <button className="btn" onClick={() => go("cards")}><Layers size={16} /> Bộ flashcard</button>
        </div>
        <p className="tiny muted" style={{ marginTop: 12 }}>Đã thuộc lâu dài: {cards.filter(isMastered).length}/{cards.length} thẻ (khoảng ôn ≥ 21 ngày).</p>
      </div>

      <div className="card pad-l">
        <div className="card-title"><Target size={20} color="#b86a50" /> Cần cải thiện</div>
        {stats.length === 0 ? <p className="soft">Làm vài bài quiz để hệ thống biết bạn mạnh và yếu ở đâu.</p> : weak.length === 0 ? <p className="soft">Hiện chưa có khái niệm nào yếu. Tuyệt vời!</p> : (
          <div className="col" style={{ gap: 10 }}>
            {weak.slice(0, 6).map((w) => (
              <div key={w.concept} className="row"><span className="grow small">{w.concept}</span><span className="tiny muted">{w.correct}/{w.attempts} đúng</span>
                <div className="progress" style={{ width: 90 }}><span style={{ width: `${w.accuracy * 100}%`, background: "#b86a50" }} /></div></div>
            ))}
            <button className="btn primary" disabled={busy || !ai?.configured} onClick={practiceWeak}>{busy ? <span className="spinner" /> : <Brain size={16} />} Luyện riêng các điểm yếu</button>
            {!ai?.configured && <span className="tiny muted">Cần bật AI để tạo câu hỏi mới. Bạn vẫn có thể dùng “Ôn câu sai”.</span>}
          </div>
        )}
        {err && <div className="notice warn small" style={{ marginTop: 10 }}>{err}</div>}
        {mastered.length > 0 && (
          <>
            <div className="divider" />
            <div className="eyebrow" style={{ marginBottom: 8 }}>Đã nắm vững</div>
            <div className="row wrap" style={{ gap: 6 }}>{mastered.map((m) => <span key={m.concept} className="badge green"><CheckCircle2 size={11} /> {m.concept}</span>)}</div>
          </>
        )}
      </div>

      <div className="card pad-l" style={{ gridColumn: "1 / -1" }}>
        <div className="card-title"><ListChecks size={20} color="var(--slate)" /> Kết quả gần đây</div>
        {results.length === 0 ? <p className="soft">Chưa có bài nào.</p> : results.map((r) => (
          <div key={r.id} className="list-row">
            <span className="title grow">{r.title}</span>
            <span className="tiny muted">{timeAgo(r.at)}</span>
            <span className={`badge ${r.score >= 0.8 ? "green" : r.score >= 0.5 ? "gold" : "red"}`}>{Math.round(r.score * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------- Quiz tab ----------------
function QuizTab({ onRun }: { onRun: (q: Quiz) => void }) {
  const { settings } = useSettings();
  const ai = useAiStatus();
  const quizzes = useLiveQuery(() => db.quizzes.orderBy("createdAt").reverse().toArray(), []) ?? [];
  const results = useLiveQuery(() => db.results.toArray(), []) ?? [];
  const [sel, setSel] = useState<Selection>({ docIds: [], notebookIds: [] });
  const [preset, setPreset] = useState(PRESETS[0]);
  const [types, setTypes] = useState<string[]>(PRESETS[0].types);
  const [count, setCount] = useState(PRESETS[0].count);
  const [focus, setFocus] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const generate = async () => {
    setErr(null); setNote(null); setBusy(true);
    try {
      const chunks = await buildCorpus(sel);
      if (!chunks.length) throw new AiError("empty", "Các nguồn đã chọn chưa có chữ (có thể cần chạy OCR).");
      const refs = focus.trim() ? rank(focus, chunks, { k: 18, fullUnder: 90000 }) : wholeCorpus(chunks, 120000).refs;
      if (!focus.trim() && wholeCorpus(chunks, 120000).truncated) setNote("Tài liệu dài nên AI chỉ dùng phần đầu (khoảng 120.000 ký tự). Nhập “Tập trung vào” để chọn đúng phần cần luyện.");
      const data = await jsonAI<{ title: string; items: QuizItem[] }>({ task: "quiz", sources: forWire(refs), count, types, focus, language: settings.aiLanguage, level: settings.aiLevel });
      const srcs = await listSources(sel);
      const quiz: Quiz = { id: uid(), title: data.title || `${preset.name}: ${srcs.map((s) => s.name).join(", ").slice(0, 60)}`, kind: preset.name, items: data.items, sources: srcs, createdAt: Date.now() };
      await db.quizzes.add(quiz);
      logActivity("quiz-new", `Tạo “${quiz.title}” (${quiz.items.length} câu)`, quiz.id);
      onRun(quiz);
    } catch (e) { setErr((e as AiError).message); }
    setBusy(false);
  };

  return (
    <div className="grid split-grid">
      <div className="card pad-l">
        <div className="card-title"><Sparkles size={20} color="var(--gold)" /> Tạo bài luyện từ tài liệu</div>
        <AiBanner />
        <SourcePicker value={sel} onChange={setSel} compact />
        <div className="divider" />
        <div className="eyebrow" style={{ marginBottom: 8 }}>Dạng bài</div>
        <div className="row wrap" style={{ gap: 6, marginBottom: 12 }}>
          {PRESETS.map((p) => <button key={p.id} className={`chip ${preset.id === p.id ? "on" : ""}`} onClick={() => { setPreset(p); setTypes(p.types); setCount(p.count); }}>{p.name}</button>)}
        </div>
        <div className="row wrap" style={{ gap: 4, marginBottom: 12 }}>
          {Object.entries(TYPE_LABEL).map(([k, v]) => (
            <label key={k} className="check-row" style={{ minHeight: 34 }}><input type="checkbox" checked={types.includes(k)} onChange={() => setTypes(types.includes(k) ? types.filter((t) => t !== k) : [...types, k])} />{v}</label>
          ))}
        </div>
        <div className="grid" style={{ gridTemplateColumns: "120px 1fr", gap: 12 }}>
          <label className="field">Số câu<input className="input" type="number" min={3} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} /></label>
          <label className="field">Tập trung vào (không bắt buộc)<input className="input" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="VD: chương 4 — WACC, cấu trúc vốn" /></label>
        </div>
        {err && <div className="notice warn" style={{ marginTop: 12 }}>{err}</div>}
        {note && <div className="notice small" style={{ marginTop: 12 }}>{note}</div>}
        <button className="btn primary" style={{ marginTop: 16, width: "100%" }} disabled={busy || !types.length || !ai?.configured || sel.docIds.length + sel.notebookIds.length === 0} onClick={generate}>
          {busy ? <><span className="spinner" /> AI đang soạn câu hỏi… (khoảng 20–40 giây)</> : <><Sparkles size={17} /> Tạo và bắt đầu</>}
        </button>
      </div>
      <div className="card pad-l">
        <div className="card-title"><ListChecks size={20} color="var(--slate)" /> Bài đã tạo</div>
        {quizzes.length === 0 ? <p className="soft">Bài bạn tạo sẽ được lưu ở đây để làm lại bất cứ lúc nào, kể cả khi không có mạng.</p> : quizzes.map((q) => {
          const best = results.filter((r) => r.quizId === q.id).sort((a, b) => b.score - a.score)[0];
          return (
            <div key={q.id} className="list-row">
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="title">{q.title}</div>
                <div className="tiny muted">{q.items.length} câu · {q.kind} · {timeAgo(q.createdAt)}{best ? ` · cao nhất ${Math.round(best.score * 100)}%` : ""}</div>
              </div>
              <button className="btn small primary" onClick={() => onRun(q)}><Play size={14} /> Làm</button>
              <button className="btn icon small ghost" onClick={() => confirm("Xóa bài này?") && db.quizzes.delete(q.id)} aria-label="Xóa"><Trash2 size={15} /></button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------- Flashcards ----------------
function CardsTab({ onStudy }: { onStudy: (c: Flashcard[], t: string) => void }) {
  const decks = useLiveQuery(() => db.decks.orderBy("createdAt").reverse().toArray(), []) ?? [];
  const cards = useLiveQuery(() => db.cards.toArray(), []) ?? [];
  const [open, setOpen] = useState<Deck | null>(null);
  const [creating, setCreating] = useState(false);
  if (open) return <DeckView deck={open} onBack={() => setOpen(null)} onStudy={onStudy} />;
  return (
    <>
      <div className="row between" style={{ marginBottom: 16 }}>
        <p className="soft" style={{ margin: 0 }}>Mỗi thẻ được lên lịch ôn theo thuật toán lặp lại ngắt quãng (SM-2).</p>
        <button className="btn primary" onClick={() => setCreating(true)}><Plus size={17} /> Bộ thẻ mới</button>
      </div>
      {decks.length === 0 ? (
        <Empty icon={<Layers size={32} />} title="Chưa có bộ flashcard" text="Tạo bộ thẻ cho thuật ngữ, định nghĩa, công thức. Có thể tự viết hoặc để AI tạo từ tài liệu." action={<button className="btn primary" onClick={() => setCreating(true)}><Plus size={17} /> Tạo bộ thẻ</button>} />
      ) : (
        <div className="grid g3">
          {decks.map((d) => {
            const dc = cards.filter((c) => c.deckId === d.id);
            const due = dc.filter((c) => c.due <= Date.now());
            return (
              <div key={d.id} className="card" style={{ cursor: "pointer" }} onClick={() => setOpen(d)}>
                <div className="row between"><Layers size={20} color="var(--gold)" />{due.length > 0 && <span className="badge gold">{due.length} đến hạn</span>}</div>
                <h3 style={{ margin: "10px 0 4px" }}>{d.title}</h3>
                <div className="tiny muted">{dc.length} thẻ · đã thuộc {dc.filter(isMastered).length}</div>
                <div className="progress" style={{ marginTop: 10 }}><span style={{ width: `${dc.length ? (dc.filter(isMastered).length / dc.length) * 100 : 0}%` }} /></div>
                {due.length > 0 && <button className="btn small primary" style={{ marginTop: 12 }} onClick={(e) => { e.stopPropagation(); onStudy(due, d.title); }}><Play size={14} /> Ôn {due.length} thẻ</button>}
              </div>
            );
          })}
        </div>
      )}
      <NewDeckModal open={creating} onClose={() => setCreating(false)} onCreated={(d) => { setCreating(false); setOpen(d); }} />
    </>
  );
}

function NewDeckModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (d: Deck) => void }) {
  const [title, setTitle] = useState("");
  const save = async () => { const d: Deck = { id: uid(), title: title.trim() || "Bộ thẻ mới", sources: [], createdAt: Date.now() }; await db.decks.add(d); setTitle(""); onCreated(d); };
  return (
    <Modal open={open} onClose={onClose} title="Bộ thẻ mới" actions={<><button className="btn" onClick={onClose}>Hủy</button><button className="btn primary" onClick={save}>Tạo</button></>}>
      <input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Thuật ngữ Ngân hàng thương mại" onKeyDown={(e) => e.key === "Enter" && save()} />
    </Modal>
  );
}

function DeckView({ deck, onBack, onStudy }: { deck: Deck; onBack: () => void; onStudy: (c: Flashcard[], t: string) => void }) {
  const { settings } = useSettings();
  const ai = useAiStatus();
  const cards = useLiveQuery(() => db.cards.where("deckId").equals(deck.id).toArray(), [deck.id]) ?? [];
  const [edit, setEdit] = useState<Partial<Flashcard> | null>(null);
  const [gen, setGen] = useState(false);
  const [sel, setSel] = useState<Selection>({ docIds: [], notebookIds: [] });
  const [count, setCount] = useState(15);
  const [focus, setFocus] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const due = cards.filter((c) => c.due <= Date.now());

  const saveCard = async () => {
    if (!edit?.front?.trim() || !edit.back?.trim()) return;
    if (edit.id) await db.cards.update(edit.id, { front: edit.front, back: edit.back, concept: edit.concept ?? "" });
    else await db.cards.add(newCard(deck.id, edit.front, edit.back, edit.concept ?? "", uid()));
    setEdit(null);
  };
  const generate = async () => {
    setErr(null); setBusy(true);
    try {
      const chunks = await buildCorpus(sel);
      const refs = focus.trim() ? rank(focus, chunks, { k: 18, fullUnder: 90000 }) : wholeCorpus(chunks, 120000).refs;
      const data = await jsonAI<{ title: string; cards: { front: string; back: string; concept: string }[] }>({ task: "flashcards", sources: forWire(refs), count, focus, language: settings.aiLanguage, level: settings.aiLevel });
      await db.cards.bulkAdd(data.cards.map((c) => newCard(deck.id, c.front, c.back, c.concept, uid())));
      const srcs = await listSources(sel);
      await db.decks.update(deck.id, { sources: [...deck.sources, ...srcs] });
      logActivity("cards-new", `AI tạo ${data.cards.length} thẻ cho “${deck.title}”`, deck.id);
      setGen(false);
    } catch (e) { setErr((e as AiError).message); }
    setBusy(false);
  };

  return (
    <div>
      <div className="row wrap" style={{ marginBottom: 18 }}>
        <button className="btn ghost" onClick={onBack}>← Các bộ thẻ</button>
        <h2 className="grow" style={{ margin: 0 }}>{deck.title}</h2>
        <button className="btn" onClick={() => setEdit({ front: "", back: "", concept: "" })}><Plus size={16} /> Thêm thẻ</button>
        <button className="btn" onClick={() => setGen(true)}><Sparkles size={16} /> Tạo bằng AI</button>
        <button className="btn primary" disabled={!cards.length} onClick={() => onStudy(due.length ? due : cards, deck.title)}><Play size={16} /> {due.length ? `Ôn ${due.length} thẻ đến hạn` : "Học lại tất cả"}</button>
        <button className="btn icon ghost" onClick={async () => { if (confirm("Xóa bộ thẻ và toàn bộ thẻ?")) { await db.cards.where("deckId").equals(deck.id).delete(); await db.decks.delete(deck.id); onBack(); } }} aria-label="Xóa bộ"><Trash2 size={17} /></button>
      </div>
      {cards.length === 0 ? <Empty title="Bộ thẻ trống" text="Thêm thẻ thủ công hoặc để AI tạo từ tài liệu." /> : (
        <div className="card" style={{ padding: 8 }}>
          {cards.sort((a, b) => a.createdAt - b.createdAt).map((c) => (
            <div key={c.id} className="list-row" style={{ alignItems: "flex-start" }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{c.front}</div>
                <div className="small soft" style={{ whiteSpace: "pre-line", fontFamily: "var(--font-read)" }}>{c.back.slice(0, 220)}</div>
                <div className="tiny muted" style={{ marginTop: 4 }}>{c.concept && <span className="tag" style={{ marginRight: 6 }}>{c.concept}</span>}{c.lastReviewed ? `Ôn lần tới: ${c.due <= Date.now() ? "đến hạn" : new Date(c.due).toLocaleDateString("vi-VN")}` : "Thẻ mới"}</div>
              </div>
              <button className="btn icon small ghost" onClick={() => setEdit(c)} aria-label="Sửa"><Pencil size={15} /></button>
              <button className="btn icon small ghost" onClick={() => db.cards.delete(c.id)} aria-label="Xóa"><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Sửa thẻ" : "Thẻ mới"} actions={<><button className="btn" onClick={() => setEdit(null)}>Hủy</button><button className="btn primary" onClick={saveCard}>Lưu</button></>}>
        <div className="col" style={{ gap: 12 }}>
          <label className="field">Mặt trước (thuật ngữ / câu hỏi)<textarea className="textarea" value={edit?.front ?? ""} onChange={(e) => setEdit({ ...edit, front: e.target.value })} /></label>
          <label className="field">Mặt sau (đáp án)<textarea className="textarea" value={edit?.back ?? ""} onChange={(e) => setEdit({ ...edit, back: e.target.value })} /></label>
          <label className="field">Khái niệm (để theo dõi tiến độ)<input className="input" value={edit?.concept ?? ""} onChange={(e) => setEdit({ ...edit, concept: e.target.value })} /></label>
        </div>
      </Modal>
      <Modal open={gen} onClose={() => setGen(false)} title="Tạo thẻ bằng AI" wide actions={<><button className="btn" onClick={() => setGen(false)}>Hủy</button><button className="btn primary" disabled={busy || !ai?.configured || sel.docIds.length + sel.notebookIds.length === 0} onClick={generate}>{busy ? <><span className="spinner" /> Đang tạo…</> : "Tạo thẻ"}</button></>}>
        <AiBanner />
        <SourcePicker value={sel} onChange={setSel} compact />
        <div className="grid" style={{ gridTemplateColumns: "120px 1fr", gap: 12, marginTop: 12 }}>
          <label className="field">Số thẻ<input className="input" type="number" min={5} max={40} value={count} onChange={(e) => setCount(Number(e.target.value))} /></label>
          <label className="field">Tập trung vào<input className="input" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="VD: thuật ngữ chương 2" /></label>
        </div>
        {err && <div className="notice warn" style={{ marginTop: 12 }}>{err}</div>}
      </Modal>
    </div>
  );
}

// ---------------- Mistakes ----------------
function MistakesTab({ onRun }: { onRun: (q: Quiz) => void }) {
  const attempts = useLiveQuery(() => db.attempts.orderBy("at").reverse().toArray(), []) ?? [];
  const quizzes = useLiveQuery(() => db.quizzes.toArray(), []) ?? [];
  // latest attempt per question; keep those still wrong
  const latest = new Map<string, (typeof attempts)[number]>();
  for (const a of attempts) { const k = `${a.quizId}:${a.itemIndex}`; if (!latest.has(k)) latest.set(k, a); }
  const wrong = [...latest.values()].filter((a) => !a.correct);
  const repeated = attempts.filter((a) => !a.correct).reduce<Record<string, number>>((m, a) => ((m[a.concept] = (m[a.concept] ?? 0) + 1), m), {});
  const items = wrong.map((a) => quizzes.find((q) => q.id === a.quizId)?.items[a.itemIndex]).filter(Boolean) as QuizItem[];

  const start = () => {
    const quiz: Quiz = { id: uid(), title: "Ôn lại câu sai", kind: "Review mistakes", items, sources: [], createdAt: Date.now() };
    db.quizzes.add(quiz);
    onRun(quiz);
  };
  if (!wrong.length) return <Empty icon={<CheckCircle2 size={32} />} title="Không có câu sai nào cần ôn" text="Khi bạn trả lời sai, câu hỏi sẽ xuất hiện ở đây để làm lại cho đến khi đúng." />;
  return (
    <div className="grid g2" style={{ alignItems: "start" }}>
      <div className="card pad-l">
        <div className="card-title"><RotateCcw size={20} color="var(--mocha)" /> {wrong.length} câu đang sai</div>
        <p className="soft" style={{ marginTop: 0 }}>Làm lại để xóa khỏi danh sách. Không cần AI, dùng được khi không có mạng.</p>
        <button className="btn primary" onClick={start} disabled={!items.length}><Play size={16} /> Làm lại các câu sai</button>
        <div className="divider" />
        {wrong.slice(0, 20).map((a) => (
          <div key={a.id} className="list-row" style={{ alignItems: "flex-start" }}>
            <div className="grow"><div className="small" style={{ fontWeight: 500 }}>{a.question.slice(0, 140)}</div><div className="tiny muted">{TYPE_LABEL[a.type]} · {a.concept} · {timeAgo(a.at)}</div></div>
          </div>
        ))}
      </div>
      <div className="card pad-l">
        <div className="card-title"><AlertTriangle size={20} color="#b86a50" /> Lỗi lặp lại</div>
        {Object.entries(repeated).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([c, n]) => (
          <div key={c} className="list-row"><span className="grow small">{c}</span><span className="badge red">sai {n} lần</span></div>
        ))}
        {Object.values(repeated).every((n) => n < 2) && <p className="soft">Chưa có khái niệm nào sai lặp lại.</p>}
      </div>
    </div>
  );
}
