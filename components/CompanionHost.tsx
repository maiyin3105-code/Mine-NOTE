"use client";
import { useEffect, useRef, useState } from "react";
import { COMPANIONS, pickMessage, type CompanionEvent } from "@/lib/companions";
import { useSettings } from "@/lib/settings";
import { useCompanionImages } from "@/lib/useCompanionImages";
import { db } from "@/lib/db";
import { playSound } from "@/lib/sound";

const PROB = { always: 1, often: 0.6, sometimes: 0.35, rarely: 0.15 } as const;
const SPECIAL: CompanionEvent[] = ["goal", "milestone", "streak", "lesson"];

export default function CompanionHost() {
  const { settings } = useSettings();
  const imgs = useCompanionImages();
  const [toast, setToast] = useState<{ id: string; name: string; text: string } | null>(null);
  const lastAt = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const on = (e: Event) => {
      const ev = (e as CustomEvent).detail?.event as CompanionEvent;
      if (!ev || settings.companionEvents?.[ev] === false) return;
      if (settings.sounds) playSound(ev, settings.soundVolume);
      if (!settings.companionsEnabled) return;
      const special = SPECIAL.includes(ev);
      if (!special) {
        if (Date.now() - lastAt.current < 40_000) return; // never nag
        if (Math.random() > PROB[settings.companionFrequency]) return;
      }
      const c = settings.companionId === "random"
        ? COMPANIONS[Math.floor(Math.random() * COMPANIONS.length)]
        : COMPANIONS.find((x) => x.id === settings.companionId) ?? COMPANIONS[0];
      const own = settings.customMessages.filter((m) => m.trim());
      // Personal messages are mixed in for encouraging events (not for wrong answers unless that is all there is).
      const useOwn = own.length > 0 && ev !== "incorrect" && Math.random() < 0.5;
      const text = useOwn ? own[Math.floor(Math.random() * own.length)] : pickMessage(ev, settings.companionLanguage);
      lastAt.current = Date.now();
      setToast({ id: c.id, name: c.name, text });
      db.kv.put({ key: `companion-log:${Date.now()}`, value: { id: c.id, event: ev, text, at: Date.now() } });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setToast(null), special ? 7000 : 4500);
    };
    window.addEventListener("kd-companion", on);
    return () => window.removeEventListener("kd-companion", on);
  }, [settings.companionsEnabled, settings.companionFrequency, settings.companionId, settings.companionLanguage, settings.companionEvents, settings.customMessages, settings.sounds, settings.soundVolume]);

  if (!toast) return null;
  return (
    <div className="companion-toast no-print" role="status" onClick={() => setToast(null)}>
      <div className="avatar">{imgs[toast.id] && <img src={imgs[toast.id]} alt="" />}</div>
      <div>
        <div className="msg-who">{toast.name}</div>
        <div className="msg-text">{toast.text}</div>
      </div>
    </div>
  );
}
