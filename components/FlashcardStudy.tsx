"use client";
import { useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import { db, logActivity } from "@/lib/db";
import { preview, review, type Grade } from "@/lib/srs";
import { cheer } from "@/lib/companions";
import type { Flashcard } from "@/lib/types";
import Markdown from "./Markdown";

export default function FlashcardStudy({ cards, title, onExit }: { cards: Flashcard[]; title: string; onExit: () => void }) {
  const [queue, setQueue] = useState<Flashcard[]>(cards);
  const [flipped, setFlipped] = useState(false);
  const [stats, setStats] = useState({ again: 0, good: 0, total: 0 });
  const card = queue[0];

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === " ") { e.preventDefault(); setFlipped((f) => !f); }
      if (!flipped) return;
      if (e.key === "1") grade(0); if (e.key === "2") grade(3); if (e.key === "3") grade(4); if (e.key === "4") grade(5);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const grade = async (q: Grade) => {
    if (!card) return;
    const upd = review(card, q);
    await db.cards.put(upd);
    setStats((s) => ({ again: s.again + (q === 0 ? 1 : 0), good: s.good + (q >= 4 ? 1 : 0), total: s.total + 1 }));
    if (q >= 4) cheer("correct");
    const rest = queue.slice(1);
    // "again" cards come back at the end of this session
    setQueue(q === 0 ? [...rest, upd] : rest);
    setFlipped(false);
    if (!rest.length && q !== 0) {
      logActivity("flashcards", `Ôn ${stats.total + 1} thẻ “${title}”`);
      cheer("lesson");
    }
  };

  if (!card) {
    return (
      <div className="q-card card pad-l fade-in" style={{ textAlign: "center" }}>
        <div className="eyebrow">Hoàn thành</div>
        <h2 style={{ margin: "8px 0" }}>Bạn đã ôn xong {stats.total} lượt thẻ!</h2>
        <p className="soft" style={{ fontFamily: "var(--font-read)" }}>Các thẻ sẽ xuất hiện lại đúng lúc bạn sắp quên — đó là sức mạnh của lặp lại ngắt quãng.</p>
        <button className="btn primary" onClick={onExit}>Xong</button>
      </div>
    );
  }

  return (
    <div className="q-card">
      <div className="row between" style={{ marginBottom: 12 }}>
        <span className="small soft">{title}</span>
        <span className="small muted">Còn {queue.length} thẻ</span>
      </div>
      <div className={`flip ${flipped ? "flipped" : ""}`} onClick={() => setFlipped(!flipped)} style={{ cursor: "pointer" }}>
        <div className="flip-inner">
          <div className="flip-face">
            {card.concept && <span className="badge gold" style={{ marginBottom: 14 }}>{card.concept}</span>}
            <Markdown text={card.front} collapsible={false} className="prose" />
            <span className="tiny muted" style={{ marginTop: 18 }}><RotateCw size={12} /> Chạm để lật</span>
          </div>
          <div className="flip-face back">
            <div style={{ overflowY: "auto", maxHeight: "100%", width: "100%" }}><Markdown text={card.back} collapsible={false} className="prose" /></div>
          </div>
        </div>
      </div>
      {flipped ? (
        <div className="grid g4" style={{ gap: 10, marginTop: 18 }}>
          {([[0, "Quên", "#b86a50"], [3, "Khó", "#c5a66d"], [4, "Nhớ", "#526b79"], [5, "Dễ", "#6f8a5f"]] as [Grade, string, string][]).map(([q, l, c]) => (
            <button key={q} className="btn" style={{ flexDirection: "column", minHeight: 62, gap: 2, borderColor: c }} onClick={() => grade(q)}>
              <b style={{ color: c }}>{l}</b><span className="tiny muted">{preview(card, q)}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="row" style={{ justifyContent: "center", marginTop: 18 }}>
          <button className="btn primary" style={{ minWidth: 200 }} onClick={() => setFlipped(true)}>Hiện đáp án</button>
        </div>
      )}
      <div className="row" style={{ justifyContent: "center", marginTop: 14 }}>
        <button className="btn ghost small" onClick={onExit}>Kết thúc phiên ôn</button>
      </div>
    </div>
  );
}
