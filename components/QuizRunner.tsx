"use client";
import { useMemo, useState } from "react";
import { CheckCircle2, XCircle, ChevronRight, RotateCcw, Layers, Lightbulb, AlertTriangle, BookMarked, MinusCircle } from "lucide-react";
import { db, logActivity, uid } from "@/lib/db";
import { gradeLocal, shuffle, TYPE_LABEL } from "@/lib/practice";
import { jsonAI, AiError } from "@/lib/ai";
import { cheer } from "@/lib/companions";
import { useSettings } from "@/lib/settings";
import { newCard } from "@/lib/srs";
import type { Quiz, QuizItem } from "@/lib/types";
import Markdown from "./Markdown";
import { useAiStatus } from "./AiBanner";

interface Graded { correct: boolean; score: number; verdict: "correct" | "partial" | "incorrect"; feedback?: string; correctAnswer: string; concept: string; commonMistake: string; review: string; userAnswer: string }

export default function QuizRunner({ quiz, onExit }: { quiz: Quiz; onExit: () => void }) {
  const { settings } = useSettings();
  const ai = useAiStatus();
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [matching, setMatching] = useState<number[]>([]);
  const [graded, setGraded] = useState<Graded | null>(null);
  const [results, setResults] = useState<Graded[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [selfAssess, setSelfAssess] = useState(false);
  const [done, setDone] = useState(false);
  const item = quiz.items[i];

  // stable shuffled right column for matching questions
  const rightOrder = useMemo(() => (item?.type === "matching" ? shuffle(item.matchRight.map((_, k) => k)) : []), [item]);

  const record = async (g: Graded) => {
    setGraded(g);
    setResults((r) => [...r, g]);
    await db.attempts.add({ id: uid(), quizId: quiz.id, itemIndex: i, concept: g.concept || item.concept, question: item.question, type: item.type, correct: g.correct, score: g.score, userAnswer: g.userAnswer, feedback: g.feedback, at: Date.now() });
    cheer(g.correct ? "correct" : "incorrect");
  };

  const check = async () => {
    setErr(null);
    const base = { correctAnswer: item.answer, concept: item.concept, commonMistake: item.commonMistake, review: `Ôn lại: ${item.concept}${item.source ? ` (${item.source})` : ""}`, userAnswer: answer };
    const local = gradeLocal(item, answer, matching);
    if (local.gradable) {
      const correctAnswer = item.type === "matching" ? item.options.map((o, k) => `${o} → ${item.matchRight[k]}`).join("\n") : item.type === "tf" ? (/^t|^đ|^d/i.test(item.answer) ? "Đúng" : "Sai") : item.answer;
      await record({ ...base, correctAnswer, correct: local.correct, score: local.score, verdict: local.correct ? "correct" : local.score > 0 ? "partial" : "incorrect", userAnswer: item.type === "matching" ? JSON.stringify(matching) : answer });
      return;
    }
    // short answer / case study → AI marking when available, otherwise self-assessment
    if (!ai?.configured) { setSelfAssess(true); return; }
    setBusy(true);
    try {
      const g = await jsonAI<{ score: number; verdict: Graded["verdict"]; feedback: string; correctAnswer: string; concept: string; commonMistake: string; review: string }>({
        task: "grade", qtype: item.type, question: item.question, modelAnswer: item.answer, userAnswer: answer, language: settings.aiLanguage, level: settings.aiLevel,
        sources: [{ tag: "S1", name: item.source || "Tài liệu", pageLabel: "", text: item.explanation }],
      });
      await record({ ...g, correct: g.verdict === "correct", userAnswer: answer, concept: g.concept || item.concept });
    } catch (e) {
      setErr((e as AiError).message + " Bạn có thể tự đánh giá bên dưới.");
      setSelfAssess(true);
    }
    setBusy(false);
  };

  const self = (v: "correct" | "partial" | "incorrect") => {
    setSelfAssess(false);
    record({ correct: v === "correct", score: v === "correct" ? 1 : v === "partial" ? 0.5 : 0, verdict: v, correctAnswer: item.answer, concept: item.concept, commonMistake: item.commonMistake, review: `Ôn lại: ${item.concept}`, userAnswer: answer, feedback: "Tự đánh giá." });
  };

  const next = async () => {
    if (i + 1 < quiz.items.length) {
      setI(i + 1); setAnswer(""); setMatching([]); setGraded(null); setSelfAssess(false); setErr(null);
    } else {
      const all = results;
      const score = all.reduce((a, r) => a + r.score, 0) / Math.max(1, all.length);
      await db.results.add({ id: uid(), quizId: quiz.id, title: quiz.title, score, total: all.length, at: Date.now() });
      logActivity("quiz", `Hoàn thành “${quiz.title}” — ${Math.round(score * 100)}%`, quiz.id);
      cheer("lesson");
      setDone(true);
    }
  };

  const saveWrongToCards = async () => {
    let deck = (await db.decks.toArray()).find((d) => d.title === "Câu sai cần nhớ");
    if (!deck) { deck = { id: uid(), title: "Câu sai cần nhớ", description: "Tự động thêm từ các câu trả lời sai", sources: quiz.sources, createdAt: Date.now() }; await db.decks.add(deck); }
    const wrong = quiz.items.filter((_, k) => results[k] && !results[k].correct);
    await db.cards.bulkAdd(wrong.map((w) => newCard(deck!.id, w.question, `${w.type === "matching" ? w.options.map((o, k) => `${o} → ${w.matchRight[k]}`).join("; ") : w.answer}\n\n${w.explanation}`, w.concept, uid())));
    alert(`Đã thêm ${wrong.length} thẻ vào bộ “Câu sai cần nhớ”.`);
  };

  if (done) {
    const score = results.reduce((a, r) => a + r.score, 0) / Math.max(1, results.length);
    const byConcept: Record<string, { ok: number; n: number }> = {};
    results.forEach((r, k) => { const c = quiz.items[k].concept || "Khác"; byConcept[c] ??= { ok: 0, n: 0 }; byConcept[c].n++; byConcept[c].ok += r.score; });
    const wrongCount = results.filter((r) => !r.correct).length;
    return (
      <div className="q-card card pad-l fade-in">
        <div className="eyebrow">Kết quả</div>
        <h2 style={{ margin: "6px 0 4px" }}>{quiz.title}</h2>
        <div className="row" style={{ gap: 26, margin: "18px 0" }}>
          <div className="stat"><span className="n">{Math.round(score * 100)}%</span><span className="l">Điểm</span></div>
          <div className="stat"><span className="n">{results.filter((r) => r.correct).length}/{results.length}</span><span className="l">Câu đúng</span></div>
        </div>
        <p className="soft" style={{ fontFamily: "var(--font-read)" }}>{score >= 0.85 ? "Rất tốt! Bạn nắm chắc phần này." : score >= 0.6 ? "Khá tốt. Xem lại các khái niệm còn yếu bên dưới nhé." : "Không sao cả, đây là lúc tốt nhất để ôn lại. Tập trung vào các khái niệm bên dưới."}</p>
        <div className="col" style={{ gap: 8, marginTop: 14 }}>
          {Object.entries(byConcept).map(([c, v]) => (
            <div key={c} className="row"><span className="grow small">{c}</span><div className="progress" style={{ width: 160 }}><span style={{ width: `${(v.ok / v.n) * 100}%`, background: v.ok / v.n < 0.6 ? "#b86a50" : undefined }} /></div><span className="tiny muted" style={{ width: 40 }}>{Math.round((v.ok / v.n) * 100)}%</span></div>
          ))}
        </div>
        <div className="row wrap" style={{ marginTop: 22 }}>
          <button className="btn primary" onClick={onExit}>Xong</button>
          {wrongCount > 0 && <button className="btn" onClick={saveWrongToCards}><Layers size={16} /> Đưa {wrongCount} câu sai vào flashcard</button>}
          <button className="btn" onClick={() => { setI(0); setResults([]); setDone(false); setGraded(null); setAnswer(""); setMatching([]); }}><RotateCcw size={16} /> Làm lại</button>
        </div>
      </div>
    );
  }

  if (!item) return null;
  const canCheck = item.type === "matching" ? matching.filter((x) => x !== undefined).length === item.options.length : answer.trim().length > 0;

  return (
    <div className="q-card fade-in">
      <div className="row between" style={{ marginBottom: 10 }}>
        <div className="row"><span className="badge gold">{TYPE_LABEL[item.type]}</span>{item.concept && <span className="tag">{item.concept}</span>}</div>
        <span className="small muted">Câu {i + 1} / {quiz.items.length}</span>
      </div>
      <div className="progress" style={{ marginBottom: 18 }}><span style={{ width: `${(i / quiz.items.length) * 100}%` }} /></div>
      <div className="card pad-l">
        <div className="q-text"><Markdown text={item.question} collapsible={false} className="prose" /></div>

        {item.type === "mcq" && item.options.map((o, k) => {
          const isAns = graded && (o.trim() === item.answer.trim() || "abcd"[k] === item.answer.trim().toLowerCase());
          return (
            <button key={k} disabled={!!graded} className={`opt ${answer === o ? "sel" : ""} ${graded && isAns ? "right" : ""} ${graded && answer === o && !isAns ? "wrong" : ""}`} onClick={() => setAnswer(o)}>
              <span className="k">{"ABCD"[k]}</span><span>{o}</span>
            </button>
          );
        })}
        {item.type === "tf" && ["true", "false"].map((v) => {
          const isAns = graded && ((v === "true") === /^(t|đ|d|true)/i.test(item.answer));
          return (
            <button key={v} disabled={!!graded} className={`opt ${answer === v ? "sel" : ""} ${graded && isAns ? "right" : ""} ${graded && answer === v && !isAns ? "wrong" : ""}`} onClick={() => setAnswer(v)}>
              <span className="k">{v === "true" ? "Đ" : "S"}</span><span>{v === "true" ? "Đúng (True)" : "Sai (False)"}</span>
            </button>
          );
        })}
        {(item.type === "fill" || item.type === "calculation") && (
          <input className="input" style={{ fontSize: 18, minHeight: 52 }} disabled={!!graded} autoFocus value={answer} onChange={(e) => setAnswer(e.target.value)}
            inputMode={item.type === "calculation" ? "decimal" : "text"} placeholder={item.type === "calculation" ? "Nhập kết quả (chỉ con số)" : "Điền vào chỗ trống"} onKeyDown={(e) => e.key === "Enter" && canCheck && !graded && check()} />
        )}
        {(item.type === "short" || item.type === "case") && (
          <textarea className="textarea" style={{ minHeight: 140, fontSize: 17 }} disabled={!!graded} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Viết câu trả lời của bạn…" />
        )}
        {item.type === "matching" && (
          <div className="col" style={{ gap: 10 }}>
            {item.options.map((o, k) => (
              <div key={k} className="match-grid" style={{ alignItems: "center" }}>
                <div className="opt" style={{ marginTop: 0, cursor: "default" }}><span className="k">{k + 1}</span>{o}</div>
                <select className="select" disabled={!!graded} value={matching[k] ?? ""} style={{ minHeight: 56, borderColor: graded ? (matching[k] === k ? "#6f8a5f" : "#b86a50") : undefined }}
                  onChange={(e) => { const m = matching.slice(); m[k] = Number(e.target.value); setMatching(m); }}>
                  <option value="" disabled>Chọn ý tương ứng…</option>
                  {rightOrder.map((r) => <option key={r} value={r}>{item.matchRight[r]}</option>)}
                </select>
              </div>
            ))}
          </div>
        )}

        {err && <div className="notice warn" style={{ marginTop: 14 }}>{err}</div>}

        {selfAssess && !graded && (
          <div className="feedback">
            <div className="eyebrow" style={{ marginBottom: 6 }}>Đáp án mẫu</div>
            <div className="prose" style={{ fontSize: 17 }}><Markdown text={item.answer} collapsible={false} /></div>
            <p className="small soft">{ai?.configured ? "" : "AI chưa được bật nên không chấm tự động được câu tự luận. "}So sánh với câu trả lời của bạn và tự đánh giá:</p>
            <div className="row wrap">
              <button className="btn" onClick={() => self("correct")}><CheckCircle2 size={16} color="#6f8a5f" /> Đúng</button>
              <button className="btn" onClick={() => self("partial")}><MinusCircle size={16} color="#c5a66d" /> Đúng một phần</button>
              <button className="btn" onClick={() => self("incorrect")}><XCircle size={16} color="#b86a50" /> Chưa đúng</button>
            </div>
          </div>
        )}

        {graded && <Feedback g={graded} item={item} />}

        <div className="row" style={{ marginTop: 20, justifyContent: "flex-end" }}>
          <button className="btn ghost" onClick={onExit}>Thoát</button>
          {!graded ? (
            <button className="btn primary" disabled={!canCheck || busy || selfAssess} onClick={check}>{busy ? <><span className="spinner" /> Đang chấm…</> : "Kiểm tra"}</button>
          ) : (
            <button className="btn primary" onClick={next}>{i + 1 < quiz.items.length ? <>Câu tiếp <ChevronRight size={16} /></> : "Xem kết quả"}</button>
          )}
        </div>
      </div>
    </div>
  );
}

function Feedback({ g, item }: { g: Graded; item: QuizItem }) {
  return (
    <div className={`feedback fade-in ${g.correct ? "ok" : "bad"}`}>
      <div className="row" style={{ marginBottom: 8, fontWeight: 600 }}>
        {g.verdict === "correct" ? <><CheckCircle2 color="#6f8a5f" size={20} /> Chính xác!</> : g.verdict === "partial" ? <><MinusCircle color="#c5a66d" size={20} /> Đúng một phần ({Math.round(g.score * 100)}%)</> : <><XCircle color="#b86a50" size={20} /> Chưa đúng</>}
      </div>
      {g.feedback && g.feedback !== "Tự đánh giá." && <div className="prose" style={{ fontSize: 16, marginBottom: 10 }}><Markdown text={g.feedback} collapsible={false} /></div>}
      {!g.correct && (
        <div style={{ marginBottom: 10 }}>
          <div className="eyebrow">Đáp án đúng</div>
          <div className="prose" style={{ fontSize: 16, whiteSpace: "pre-line" }}><Markdown text={g.correctAnswer} collapsible={false} /></div>
        </div>
      )}
      <div className="col" style={{ gap: 10 }}>
        <div className="kblock key"><div className="k-label"><Lightbulb size={13} /> Vì sao</div><div className="prose" style={{ fontSize: 16 }}><Markdown text={item.explanation} collapsible={false} /></div></div>
        {g.commonMistake && <div className="kblock warning"><div className="k-label"><AlertTriangle size={13} /> Lỗi thường gặp</div><p style={{ margin: 0, fontFamily: "var(--font-read)" }}>{g.commonMistake}</p></div>}
        <div className="small soft row" style={{ gap: 6 }}><BookMarked size={15} /> Khái niệm: <b>{g.concept || item.concept}</b>{item.source && <> · Nguồn: {item.source}</>}</div>
        {!g.correct && <div className="small soft">Nên ôn: {g.review}</div>}
      </div>
    </div>
  );
}
