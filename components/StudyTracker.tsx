"use client";
import { useEffect } from "react";
import { db, todayKey } from "@/lib/db";
import { cheer } from "@/lib/companions";
import { useSettings } from "@/lib/settings";

const TICK = 15; // seconds
const IDLE = 120; // seconds without interaction = not studying

/** Counts active study time (app visible + recent interaction) into studyDays. */
export default function StudyTracker() {
  const { settings } = useSettings();
  useEffect(() => {
    let last = Date.now();
    const mark = () => (last = Date.now());
    const evs = ["pointerdown", "keydown", "scroll", "wheel", "touchstart"];
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true, capture: true }));
    const id = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last > IDLE * 1000) return;
      const key = todayKey();
      // a new study session starts after 30 minutes without activity
      const lastTick = Number(localStorage.getItem("kd-last-tick") || 0);
      if (Date.now() - lastTick > 30 * 60000) db.activity.add({ type: "session", label: "Bắt đầu buổi học", at: Date.now() });
      localStorage.setItem("kd-last-tick", String(Date.now()));
      const row = await db.studyDays.get(key);
      const seconds = (row?.seconds ?? 0) + TICK;
      await db.studyDays.put({ date: key, seconds });
      // daily goal reached
      const goal = settings.dailyGoalMinutes * 60;
      if (goal > 0 && seconds >= goal && seconds - TICK < goal) {
        cheer("goal");
        db.activity.add({ type: "goal", label: `Đạt mục tiêu ${settings.dailyGoalMinutes} phút hôm nay`, at: Date.now() });
      }
      // milestones in total hours
      if (seconds % 600 === 0) {
        const all = await db.studyDays.toArray();
        const total = all.reduce((a, d) => a + d.seconds, 0);
        for (const h of [1, 5, 10, 25, 50, 100, 200]) {
          const k = `milestone:${h}`;
          if (total >= h * 3600 && !(await db.kv.get(k))) {
            await db.kv.put({ key: k, value: Date.now() });
            db.activity.add({ type: "milestone", label: `Cột mốc: ${h} giờ học`, at: Date.now() });
            cheer("milestone");
            break;
          }
        }
        // consistency: 3+ consecutive days, once per day
        const sk = `streak-cheer:${key}`;
        if (!(await db.kv.get(sk))) {
          const set = new Set(all.filter((d) => d.seconds >= 300).map((d) => d.date));
          let n = 0;
          const d = new Date();
          while (set.has(todayKey(d))) { n++; d.setDate(d.getDate() - 1); }
          if (n >= 3) {
            await db.kv.put({ key: sk, value: n });
            cheer("streak");
          }
        }
      }
    }, TICK * 1000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, mark, { capture: true } as EventListenerOptions));
      window.clearInterval(id);
    };
  }, [settings.dailyGoalMinutes]);
  return null;
}
