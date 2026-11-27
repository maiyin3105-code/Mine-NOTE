"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { db } from "./db";
import type { ExplainLevel } from "./types";

export interface Settings {
  name: string;
  theme: "ivory" | "sepia" | "night";
  uiScale: number; // 0.9 .. 1.2
  readingFont: number; // px for reading text
  readingWidth: "narrow" | "medium" | "wide";
  aiLanguage: "vi" | "en" | "bilingual";
  aiLevel: ExplainLevel;
  penOnly: boolean; // Apple Pencil draws, finger scrolls
  dailyGoalMinutes: number;
  companionsEnabled: boolean;
  companionId: string; // "random" or companion id
  companionFrequency: "always" | "often" | "sometimes" | "rarely";
  companionLanguage: "vi" | "en" | "ko-mix";
  sidebarCollapsed: boolean;
}

export const defaultSettings: Settings = {
  name: "",
  theme: "ivory",
  uiScale: 1,
  readingFont: 19,
  readingWidth: "medium",
  aiLanguage: "vi",
  aiLevel: "standard",
  penOnly: true,
  dailyGoalMinutes: 45,
  companionsEnabled: true,
  companionId: "random",
  companionFrequency: "sometimes",
  companionLanguage: "vi",
  sidebarCollapsed: false,
};

interface Ctx {
  settings: Settings;
  loaded: boolean;
  update: (patch: Partial<Settings>) => void;
}

const SettingsContext = createContext<Ctx>({ settings: defaultSettings, loaded: false, update: () => {} });

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    db.kv.get("settings").then((row) => {
      if (row?.value) setSettings({ ...defaultSettings, ...(row.value as Partial<Settings>) });
      setLoaded(true);
    }).catch(() => setLoaded(true));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.style.setProperty("--ui-scale", String(settings.uiScale));
    root.style.setProperty("--reading-font", `${settings.readingFont}px`);
    root.style.setProperty(
      "--reading-width",
      settings.readingWidth === "narrow" ? "600px" : settings.readingWidth === "wide" ? "860px" : "720px",
    );
  }, [settings.theme, settings.uiScale, settings.readingFont, settings.readingWidth]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      db.kv.put({ key: "settings", value: next });
      return next;
    });
  }, []);

  return <SettingsContext.Provider value={{ settings, loaded, update }}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);
