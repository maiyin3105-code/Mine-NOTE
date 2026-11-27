"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRight, GraduationCap, Plus, Check, Trash2, Layers, Clock, Flame, FileText, BookOpen, Upload, Sparkles, ShieldCheck, Activity as ActIcon } from "lucide-react";
import { db, todayKey, uid } from "@/lib/db";
import { useSettings, type DashWidgetId } from "@/lib/settings";
import { DocThumb, Cover } from "@/components/shared";
import { timeAgo } from "@/components/ui";
import { COMPANIONS } from "@/lib/companions";
import { useCompanionImages } from "@/lib/useCompanionImages";

function greeting(h: number) {
  if (h < 11) return "Chào buổi sáng";
  if (h < 14) return "Chào buổi trưa";
  if (h < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

export default function Home() {
  const router = useRouter();
  const { settings } = useSettings();
  const imgs = useCompanionImages();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const docs = useLiveQuery(() => db.documents.orderBy("lastOpenedAt").reverse().filter((d) => !!d.lastOpenedAt).limit(4).toArray(), []) ?? [];
  const books = useLiveQuery(() => db.notebooks.orderBy("updatedAt").reverse().limit(4).toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.where("date").equals(todayKey()).toArray(), []) ?? [];
  const cards = useLiveQuery(() => db.cards.toArray(), []) ?? [];
  const days = useLiveQuery(() => db.studyDays.toArray(), []) ?? [];
  const activity = useLiveQuery(() => db.activity.orderBy("at").reverse().filter((a) => a.type !== "session").limit(7).toArray(), []) ?? [];
  const counts = useLiveQuery(async () => ({ docs: await db.documents.count(), books: await db.notebooks.count() }), []) ?? { docs: 0, books: 0 };
  const backupInfo = useLiveQuery(async () => ({ last: (await db.kv.get("last-backup"))?.value as number | undefined, snooze: (await db.kv.get("backup-snooze"))?.value as number | undefined }), []);
  const [newTask, setNewTask] = useState("");
  const [ask, setAsk] = useState("");

  const cont = useMemo(() => {
    const d = docs[0];
    const b = books.slice().sort((x, y) => (y.lastOpenedAt ?? 0) - (x.lastOpenedAt ?? 0))[0];
    if (!d && !b) return null;
    if (d && (!b || (d.lastOpenedAt ?? 0) >= (b.lastOpenedAt ?? 0))) return { kind: "doc" as const, d };
    return { kind: "book" as const, b: b! };
  }, [docs, books]);

  const todaySec = days.find((d) => d.date === todayKey())?.seconds ?? 0;
  const goal = settings.dailyGoalMinutes * 60;
  const streak = useMemo(() => {
    const set = new Set(days.filter((d) => d.seconds >= 300).map((d) => d.date));
    let n = 0;
    const d = new Date();
    if (!set.has(todayKey(d))) d.setDate(d.getDate() - 1);
    while (set.has(todayKey(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }, [days]);
  const weekMin = useMemo(() => {
    let s = 0;
    for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); s += days.find((x) => x.date === todayKey(d))?.seconds ?? 0; }
    return Math.round(s / 60);
  }, [days]);
  const dueNow = cards.filter((c) => c.due <= Date.now()).length;
  const upcoming = useMemo(() => {
    const out: { label: string; n: number }[] = [];
    for (let i = 1; i <= 5; i++) {
      const s = new Date(); s.setHours(0, 0, 0, 0); s.setDate(s.getDate() + i);
      const e = new Date(s); e.setDate(e.getDate() + 1);
      const n = cards.filter((c) => c.due >= s.getTime() && c.due < e.getTime()).length;
      out.push({ label: i === 1 ? "Mai" : s.toLocaleDateString("vi-VN", { weekday: "short" }), n });
    }
    return out;
  }, [cards]);

  const comp = settings.companionsEnabled ? (settings.companionId === "random" ? COMPANIONS[(now?.getDate() ?? 0) % COMPANIONS.length] : COMPANIONS.find((c) => c.id === settings.companionId)) : null;

  const addTask = async () => {
    if (!newTask.trim()) return;
    await db.tasks.add({ id: uid(), text: newTask.trim(), done: false, date: todayKey(), createdAt: Date.now() });
    setNewTask("");
  };

  const widgets: Record<DashWidgetId, React.ReactNode> = {
    continue: (
          <div className="card pad-l">
            <div className="card-title">Tiếp tục học</div>
            {!cont ? (
              <div className="row wrap" style={{ gap: 12 }}>
                <p className="soft grow" style={{ margin: 0, fontFamily: "var(--font-read)" }}>Bắt đầu bằng việc tải lên một tài liệu môn học, hoặc tạo sổ tay đầu tiên.</p>
                <Link href="/documents" className="btn primary"><Upload size={17} /> Tải tài liệu</Link>
                <Link href="/books" className="btn"><Plus size={17} /> Sổ tay mới</Link>
              </div>
            ) : cont.kind === "doc" ? (
              <Link href={`/documents/${cont.d.id}`} className="row" style={{ gap: 20, alignItems: "stretch" }}>
                <div style={{ width: 96, flexShrink: 0 }}><DocThumb doc={cont.d} /></div>
                <div className="col grow" style={{ justifyContent: "center", gap: 6 }}>
                  <span className="eyebrow">Tài liệu · {timeAgo(cont.d.lastOpenedAt)}</span>
                  <h2 style={{ fontSize: "1.45rem" }}>{cont.d.name}</h2>
                  <div className="progress mocha" style={{ maxWidth: 280 }}><span style={{ width: `${cont.d.pageCount ? ((cont.d.lastPage + 1) / cont.d.pageCount) * 100 : 0}%` }} /></div>
                  <span className="small soft">Trang {cont.d.lastPage + 1} / {cont.d.pageCount}</span>
                </div>
                <span className="btn primary" style={{ alignSelf: "center" }}>Đọc tiếp <ArrowRight size={16} /></span>
              </Link>
            ) : (
              <Link href={`/books/${cont.b.id}`} className="row" style={{ gap: 20 }}>
                <div style={{ width: 90, flexShrink: 0 }}><Cover nb={cont.b} small /></div>
                <div className="col grow" style={{ gap: 6 }}>
                  <span className="eyebrow">Sổ tay · {timeAgo(cont.b.updatedAt)}</span>
                  <h2 style={{ fontSize: "1.45rem" }}>{cont.b.title}</h2>
                </div>
                <span className="btn primary">Viết tiếp <ArrowRight size={16} /></span>
              </Link>
            )}
          </div>
    ),
    ai: (
          <div className="card pad-l" style={{ background: "linear-gradient(135deg, var(--surface), var(--surface-2))" }}>
            <div className="card-title"><GraduationCap size={21} color="var(--gold)" /> Hỏi AI Tutor</div>
            <form className="row" onSubmit={(e) => { e.preventDefault(); router.push(`/tutor${ask.trim() ? `?q=${encodeURIComponent(ask.trim())}` : ""}`); }}>
              <input className="input grow" value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="VD: Giải thích WACC thật dễ hiểu…" />
              <button className="btn primary" type="submit"><ArrowRight size={18} /></button>
            </form>
            <p className="tiny muted" style={{ marginBottom: 0 }}>AI trả lời dựa trên tài liệu và sổ tay bạn chọn, có trích dẫn trang.</p>
          </div>
    ),
    docs: (
          <div className="card pad-l">
            <div className="card-title"><FileText size={19} color="var(--mocha)" /> Tài liệu mở gần đây <Link href="/documents" className="more">Tất cả {counts.docs} →</Link></div>
            {docs.length === 0 ? <p className="soft small">Chưa mở tài liệu nào.</p> : (
              <div className="grid g4" style={{ gap: 16 }}>
                {docs.map((d) => (
                  <Link key={d.id} href={`/documents/${d.id}`} className="doc-card">
                    <DocThumb doc={d} />
                    <div className="small" style={{ fontWeight: 500, lineHeight: 1.3, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{d.name}</div>
                  </Link>
                ))}
              </div>
            )}
          </div>
    ),
    books: (
          <div className="card pad-l">
            <div className="card-title"><BookOpen size={19} color="var(--slate)" /> Sổ tay chỉnh sửa gần đây <Link href="/books" className="more">Tất cả {counts.books} →</Link></div>
            {books.length === 0 ? <p className="soft small">Chưa có sổ tay.</p> : (
              <div className="grid g4" style={{ gap: 16 }}>
                {books.map((b) => (
                  <Link key={b.id} href={`/books/${b.id}`} className="doc-card"><Cover nb={b} small /><span className="tiny muted">{timeAgo(b.updatedAt)}</span></Link>
                ))}
              </div>
            )}
          </div>
    ),
    today: (
          <Link href="/progress" className="card pad-l" style={{ display: "block" }}>
            <div className="card-title">Hôm nay</div>
            <div className="row" style={{ gap: 18 }}>
              <Ring value={goal ? Math.min(1, todaySec / goal) : 0} label={`${Math.round(todaySec / 60)}′`} />
              <div className="col" style={{ gap: 8 }}>
                <span className="small soft"><Clock size={14} /> {Math.round(todaySec / 60)} / {settings.dailyGoalMinutes} phút mục tiêu</span>
                <span className="small soft"><Flame size={14} color="var(--gold)" /> Chuỗi {streak} ngày học</span>
                <span className="small soft"><ActIcon size={14} /> Tuần này: {weekMin} phút</span>
              </div>
            </div>
          </Link>
    ),
    tasks: (
          <div className="card pad-l">
            <div className="card-title">Việc học hôm nay</div>
            {dueNow > 0 && (
              <Link href="/practice?study=due" className="list-row" style={{ background: "var(--c-key-bg)", borderRadius: 8, marginBottom: 6 }}>
                <Layers size={17} color="var(--gold)" /><span className="grow small">Ôn {dueNow} flashcard đến hạn</span><ArrowRight size={15} />
              </Link>
            )}
            {tasks.sort((a, b) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt).map((t) => (
              <div key={t.id} className="list-row" style={{ minHeight: 46 }}>
                <button className="btn icon small" style={{ width: 28, minHeight: 28, borderRadius: 8, background: t.done ? "var(--mocha)" : undefined, borderColor: t.done ? "var(--mocha)" : undefined }}
                  onClick={() => db.tasks.update(t.id, { done: !t.done })} aria-label="Hoàn thành">{t.done && <Check size={15} color="#fff" />}</button>
                <span className="grow small" style={{ textDecoration: t.done ? "line-through" : undefined, color: t.done ? "var(--ink-mute)" : undefined }}>{t.text}</span>
                <button className="btn icon small ghost" onClick={() => db.tasks.delete(t.id)} aria-label="Xóa"><Trash2 size={14} /></button>
              </div>
            ))}
            <form className="row" style={{ marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); addTask(); }}>
              <input className="input" style={{ minHeight: 40 }} value={newTask} onChange={(e) => setNewTask(e.target.value)} placeholder="Thêm việc… (VD: đọc chương 3)" />
              <button className="btn icon small" type="submit" aria-label="Thêm"><Plus size={17} /></button>
            </form>
          </div>
    ),
    revision: (
          <div className="card pad-l">
            <div className="card-title"><Layers size={19} color="var(--gold)" /> Lịch ôn tập</div>
            {cards.length === 0 ? (
              <p className="soft small" style={{ margin: 0 }}>Chưa có flashcard. <Link href="/practice?tab=cards" style={{ color: "var(--mocha)", fontWeight: 600 }}>Tạo bộ thẻ →</Link></p>
            ) : (
              <>
                <div className="row" style={{ marginBottom: 10 }}><span className="stat"><span className="n" style={{ fontSize: "1.7rem" }}>{dueNow}</span><span className="l">thẻ cần ôn ngay</span></span></div>
                <div className="row" style={{ gap: 6 }}>
                  {upcoming.map((u) => (
                    <div key={u.label} className="col grow" style={{ alignItems: "center", gap: 2, padding: "8px 0", background: "var(--surface-2)", borderRadius: 8 }}>
                      <b style={{ fontSize: ".95rem" }}>{u.n}</b><span className="tiny muted">{u.label}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
    ),
    activity: (
          <div className="card pad-l">
            <div className="card-title"><Sparkles size={18} color="var(--gold)" /> Hoạt động gần đây</div>
            {activity.length === 0 ? <p className="soft small" style={{ margin: 0 }}>Hoạt động học của bạn sẽ hiện ở đây.</p> : activity.map((a) => (
              <div key={a.id} className="row" style={{ alignItems: "flex-start", padding: "6px 0", gap: 10 }}>
                <span style={{ width: 6, height: 6, borderRadius: 3, background: "var(--gold)", marginTop: 8, flexShrink: 0 }} />
                <span className="small grow" style={{ lineHeight: 1.45 }}>{a.label}</span>
                <span className="tiny muted" style={{ whiteSpace: "nowrap" }}>{timeAgo(a.at)}</span>
              </div>
            ))}
          </div>
    ),
  };
  const rd = settings.backupReminderDays;
  const needBackup = !!backupInfo && rd > 0 && counts.docs + counts.books > 0
    && (!backupInfo.last || Date.now() - backupInfo.last > rd * 86400000)
    && (!backupInfo.snooze || Date.now() - backupInfo.snooze > 86400000);
  const layout = settings.dashboard.filter((w) => w.visible);
  const mainW = layout.filter((w) => w.col === "main");
  const sideW = layout.filter((w) => w.col === "side");

  return (
    <div className="content">
      <div className="page-head" style={{ marginBottom: 30 }}>
        <div className="grow">
          <div className="eyebrow">{now ? now.toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : " "}</div>
          <h1 style={{ fontSize: "2.6rem" }}>{now ? greeting(now.getHours()) : "Xin chào"}{settings.name ? `, ${settings.name}` : ""}.</h1>
          <p className="lede">A little space to learn big things. {todaySec >= goal && goal > 0 ? "Bạn đã đạt mục tiêu hôm nay rồi!" : "Hôm nay mình học một chút thôi cũng được."}</p>
        </div>
        {comp && (
          <Link href="/settings?tab=experience" className="row" style={{ gap: 10 }} title="Bạn đồng hành học tập">
            <div style={{ width: 54, height: 54, borderRadius: 14, overflow: "hidden", border: "1px solid var(--line)" }}>{imgs[comp.id] && <img src={imgs[comp.id]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}</div>
            <div className="small soft" style={{ maxWidth: 150, fontFamily: "var(--font-read)" }}><b style={{ color: "var(--mocha)" }}>{comp.name}</b><br />cùng học với bạn hôm nay</div>
          </Link>
        )}
      </div>

      {needBackup && (
        <div className="notice gold" style={{ marginBottom: "var(--gap)" }}>
          <ShieldCheck size={20} style={{ flexShrink: 0 }} />
          <div className="grow small">{backupInfo?.last ? `Đã ${Math.floor((Date.now() - backupInfo.last) / 86400000)} ngày chưa sao lưu.` : "Bạn chưa sao lưu lần nào."} Dữ liệu chỉ nằm trên thiết bị này, một bản sao lưu nhỏ sẽ giữ an toàn cho ghi chép của bạn.</div>
          <Link href="/settings?tab=data" className="btn small primary">Sao lưu</Link>
          <button className="btn small ghost" onClick={() => db.kv.put({ key: "backup-snooze", value: Date.now() })}>Để sau</button>
        </div>
      )}
      <div className={`grid ${mainW.length && sideW.length ? "dash-grid" : ""}`}>
        {mainW.length > 0 && <div className="col" style={{ gap: "var(--gap)" }}>{mainW.map((w) => <div key={w.id} className="dash-widget">{widgets[w.id]}</div>)}</div>}
        {sideW.length > 0 && <div className="col" style={{ gap: "var(--gap)" }}>{sideW.map((w) => <div key={w.id} className="dash-widget">{widgets[w.id]}</div>)}</div>}
        {layout.length === 0 && <p className="soft">Bạn đã ẩn mọi mục của Trang chủ. Bật lại trong <Link href="/settings?tab=workspace" style={{ color: "var(--mocha)", fontWeight: 600 }}>Cài đặt → Không gian làm việc</Link>.</p>}
      </div>
    </div>
  );
}

function Ring({ value, label }: { value: number; label: string }) {
  const r = 34, c = 2 * Math.PI * r;
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={`Tiến độ hôm nay ${Math.round(value * 100)}%`}>
      <circle cx="42" cy="42" r={r} stroke="var(--bg-soft)" strokeWidth="7" fill="none" />
      <circle cx="42" cy="42" r={r} stroke="var(--gold)" strokeWidth="7" fill="none" strokeLinecap="round" strokeDasharray={`${c * value} ${c}`} transform="rotate(-90 42 42)" />
      <text x="42" y="47" textAnchor="middle" fontFamily="var(--font-display)" fontSize="20" fontWeight="600" fill="var(--ink)">{label}</text>
    </svg>
  );
}
