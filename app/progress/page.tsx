"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { Clock, CalendarCheck, FileText, BookOpen, CheckCircle2, Target, Layers, History } from "lucide-react";
import { db, todayKey } from "@/lib/db";
import { conceptStats } from "@/lib/practice";
import { isMastered } from "@/lib/srs";
import { useSettings } from "@/lib/settings";
import { timeAgo } from "@/components/ui";

export default function ProgressPage() {
  const { settings } = useSettings();
  const days = useLiveQuery(() => db.studyDays.toArray(), []) ?? [];
  const activity = useLiveQuery(() => db.activity.orderBy("at").reverse().toArray(), []) ?? [];
  const attempts = useLiveQuery(() => db.attempts.toArray(), []) ?? [];
  const results = useLiveQuery(() => db.results.orderBy("at").toArray(), []) ?? [];
  const cards = useLiveQuery(() => db.cards.toArray(), []) ?? [];
  const nbCount = useLiveQuery(() => db.notebooks.count(), []) ?? 0;
  const [range, setRange] = useState<14 | 30>(14);

  const totalMin = Math.round(days.reduce((a, d) => a + d.seconds, 0) / 60);
  const sessions = activity.filter((a) => a.type === "session").length;
  const docsRead = new Set(activity.filter((a) => a.type === "read").map((a) => a.refId)).size;
  const stats = useMemo(() => conceptStats(attempts), [attempts]);
  const mastered = stats.filter((s) => s.status === "mastered");
  const weak = stats.filter((s) => s.status === "weak");
  const revision = activity.filter((a) => ["quiz", "flashcards", "tutor", "ocr", "resource"].includes(a.type)).slice(0, 14);

  const series = useMemo(() => {
    const out: { key: string; label: string; min: number; today: boolean }[] = [];
    for (let i = range - 1; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const k = todayKey(d);
      out.push({ key: k, label: `${d.getDate()}/${d.getMonth() + 1}`, min: Math.round((days.find((x) => x.date === k)?.seconds ?? 0) / 60), today: i === 0 });
    }
    return out;
  }, [days, range]);
  const maxMin = Math.max(settings.dailyGoalMinutes, ...series.map((s) => s.min), 1);

  const newC = cards.filter((c) => !c.lastReviewed).length;
  const masteredC = cards.filter(isMastered).length;
  const learningC = cards.length - newC - masteredC;

  return (
    <div className="content">
      <div className="page-head">
        <div className="grow">
          <div className="eyebrow">My Progress</div>
          <h1>Tiến độ học tập</h1>
          <p className="lede">Không phải cuộc đua. Đây là nơi nhìn lại mình đã đi được bao xa và nên ôn gì tiếp theo.</p>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 18 }}>
        <Stat icon={<Clock size={18} />} n={totalMin >= 120 ? `${(totalMin / 60).toFixed(1)} giờ` : `${totalMin} phút`} l="Tổng thời gian học" />
        <Stat icon={<CalendarCheck size={18} />} n={sessions} l="Buổi học" />
        <Stat icon={<FileText size={18} />} n={docsRead} l="Tài liệu đã đọc" />
        <Stat icon={<BookOpen size={18} />} n={nbCount} l="Sổ tay đã tạo" />
      </div>

      <div className="card pad-l" style={{ marginBottom: 18 }}>
        <div className="row between" style={{ marginBottom: 16 }}>
          <div className="card-title" style={{ margin: 0 }}>Thời gian học mỗi ngày (phút)</div>
          <div className="seg"><button className={range === 14 ? "on" : ""} onClick={() => setRange(14)}>14 ngày</button><button className={range === 30 ? "on" : ""} onClick={() => setRange(30)}>30 ngày</button></div>
        </div>
        <BarChart data={series} max={maxMin} goal={settings.dailyGoalMinutes} />
        <p className="tiny muted" style={{ marginTop: 10 }}>Đường gạch: mục tiêu {settings.dailyGoalMinutes} phút/ngày. Chỉ tính thời gian bạn thực sự tương tác với ứng dụng.</p>
      </div>

      <div className="grid g2" style={{ alignItems: "start", marginBottom: 18 }}>
        <div className="card pad-l">
          <div className="card-title">Điểm luyện tập</div>
          {results.length === 0 ? <p className="soft small">Chưa có bài làm nào. <Link href="/practice?tab=quiz" style={{ color: "var(--mocha)", fontWeight: 600 }}>Làm bài đầu tiên →</Link></p> : <ScoreChart data={results.slice(-20)} />}
        </div>
        <div className="card pad-l">
          <div className="card-title"><Layers size={18} color="var(--gold)" /> Từ vựng & khái niệm (flashcard)</div>
          {cards.length === 0 ? <p className="soft small">Chưa có flashcard.</p> : (
            <>
              <div className="row" style={{ height: 16, borderRadius: 6, overflow: "hidden", gap: 2 }} role="img" aria-label={`Mới ${newC}, đang học ${learningC}, đã thuộc ${masteredC}`}>
                {[[newC, "#e2d6c3"], [learningC, "#b8956a"], [masteredC, "#4b3028"]].map(([n, c], i) => Number(n) > 0 && (
                  <span key={i} title={String(n)} style={{ flex: Number(n), background: String(c), height: "100%", borderRadius: 4 }} />
                ))}
              </div>
              <div className="row wrap" style={{ gap: 16, marginTop: 12 }}>
                <Legend c="#e2d6c3" l={`Mới · ${newC}`} />
                <Legend c="#b8956a" l={`Đang học · ${learningC}`} />
                <Legend c="#4b3028" l={`Đã thuộc · ${masteredC}`} />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="grid g2" style={{ alignItems: "start", marginBottom: 18 }}>
        <div className="card pad-l">
          <div className="card-title"><CheckCircle2 size={18} color="#6f8a5f" /> Chủ đề đã nắm vững · {mastered.length}</div>
          {mastered.length === 0 ? <p className="soft small">Trả lời đúng một khái niệm 3 lần liên tiếp để đánh dấu là đã nắm vững.</p> : (
            <div className="row wrap" style={{ gap: 6 }}>{mastered.map((m) => <span key={m.concept} className="badge green">{m.concept}</span>)}</div>
          )}
          {stats.length > 0 && (
            <>
              <div className="divider" />
              <div className="eyebrow" style={{ marginBottom: 8 }}>Tất cả khái niệm đã luyện</div>
              {stats.slice(0, 12).map((s) => (
                <div key={s.concept} className="row" style={{ padding: "5px 0" }}>
                  <span className="small grow">{s.concept}</span>
                  <div className="progress" style={{ width: 120 }}><span style={{ width: `${s.accuracy * 100}%`, background: s.status === "weak" ? "#b86a50" : s.status === "mastered" ? "#6f8a5f" : undefined }} /></div>
                  <span className="tiny muted" style={{ width: 54, textAlign: "right" }}>{s.correct}/{s.attempts}</span>
                </div>
              ))}
            </>
          )}
        </div>
        <div className="card pad-l">
          <div className="card-title"><Target size={18} color="#b86a50" /> Chủ đề cần ôn thêm · {weak.length}</div>
          {weak.length === 0 ? <p className="soft small">Chưa có chủ đề yếu.</p> : weak.map((w) => (
            <div key={w.concept} className="list-row"><span className="grow small">{w.concept}</span><span className="tiny muted">{Math.round(w.accuracy * 100)}% · {timeAgo(w.lastAt)}</span></div>
          ))}
          {weak.length > 0 && <Link href="/practice" className="btn primary small" style={{ marginTop: 12 }}>Luyện các chủ đề này</Link>}
        </div>
      </div>

      <div className="card pad-l">
        <div className="card-title"><History size={18} color="var(--slate)" /> Lịch sử ôn tập</div>
        {revision.length === 0 ? <p className="soft small">Chưa có.</p> : revision.map((a) => (
          <div key={a.id} className="list-row" style={{ minHeight: 44 }}><span className="small grow">{a.label}</span><span className="tiny muted">{new Date(a.at).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}</span></div>
        ))}
      </div>
    </div>
  );
}

function Stat({ icon, n, l }: { icon: React.ReactNode; n: React.ReactNode; l: string }) {
  return <div className="card"><div style={{ color: "var(--gold)", marginBottom: 6 }}>{icon}</div><div className="stat"><span className="n">{n}</span><span className="l">{l}</span></div></div>;
}
function Legend({ c, l }: { c: string; l: string }) {
  return <span className="row small soft" style={{ gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: c, border: "1px solid var(--line)" }} />{l}</span>;
}

function BarChart({ data, max, goal }: { data: { key: string; label: string; min: number; today: boolean }[]; max: number; goal: number }) {
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div style={{ position: "relative" }}>
      <div className="bars" style={{ height: 160, gap: data.length > 20 ? 3 : 6 }}>
        {data.map((d, i) => (
          <div key={d.key} className={`b ${d.today ? "today" : ""}`} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onClick={() => setHover(i)} style={{ position: "relative", cursor: "default" }}>
            {hover === i && <span className="chart-tip" style={{ left: "50%", bottom: `calc(${(d.min / max) * 100}% + 26px)` }}>{d.label}: {d.min} phút</span>}
            <span className="v" style={{ height: `${(d.min / max) * 100}%`, opacity: hover === null || hover === i ? 1 : 0.55 }} />
            <small>{data.length > 14 && i % 3 !== 0 && !d.today ? "\u00a0" : d.label}</small>
          </div>
        ))}
      </div>
      {goal > 0 && <div style={{ position: "absolute", left: 0, right: 0, bottom: `calc(${(goal / max) * (160 - 22)}px + 22px)`, borderTop: "1.5px dashed var(--line-strong)", pointerEvents: "none" }} />}
    </div>
  );
}

function ScoreChart({ data }: { data: { id: string; title: string; score: number; at: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 480, H = 170, P = 26;
  const x = (i: number) => P + (data.length === 1 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (data.length - 1));
  const y = (s: number) => H - P - s * (H - 2 * P);
  const path = data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.score)}`).join(" ");
  return (
    <div style={{ position: "relative" }}>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Điểm các bài luyện gần đây">
        {[0, 0.5, 1].map((g) => (<g key={g}><line x1={P} x2={W - P} y1={y(g)} y2={y(g)} stroke="var(--line)" /><text x={4} y={y(g) + 4} fontSize="10" fill="var(--ink-mute)">{g * 100}%</text></g>))}
        <path d={path} stroke="var(--mocha)" strokeWidth="2" fill="none" />
        {data.map((d, i) => (
          <g key={d.id} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <circle cx={x(i)} cy={y(d.score)} r={14} fill="transparent" />
            <circle cx={x(i)} cy={y(d.score)} r={hover === i ? 6 : 4.5} fill="var(--mocha)" stroke="var(--surface)" strokeWidth="2" />
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(data[hover].score) / H) * 100 - 6}%` }}>
          {data[hover].title.slice(0, 30)} · {Math.round(data[hover].score * 100)}%
        </div>
      )}
    </div>
  );
}
