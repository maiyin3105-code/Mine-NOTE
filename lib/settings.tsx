"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { db } from "./db";
import type { ExplainLevel, PenKind, TemplateKind } from "./types";
import type { Palette } from "./theme";
import type { CompanionEvent } from "./companions";
import { applyAppearance } from "./appearance";

export type DashWidgetId = "continue" | "ai" | "docs" | "books" | "today" | "tasks" | "revision" | "activity";
export interface DashWidget { id: DashWidgetId; visible: boolean; col: "main" | "side" }

export const DASH_WIDGETS: Record<DashWidgetId, string> = {
  continue: "Tiếp tục học",
  ai: "Hỏi AI Tutor",
  docs: "Tài liệu mở gần đây",
  books: "Sổ tay gần đây",
  today: "Hôm nay (mục tiêu, chuỗi ngày)",
  tasks: "Việc học hôm nay",
  revision: "Lịch ôn tập",
  activity: "Hoạt động gần đây",
};

export const READER_TOOLS: Record<string, string> = {
  pen: "Bút viết tay (bi, mực, chì, lông)", highlighter: "Bút dạ quang", eraser: "Tẩy", sticky: "Ghi chú dán", comment: "Bình luận",
  undo: "Hoàn tác / làm lại", zoom: "Phóng to / thu nhỏ", bookmark: "Đánh dấu trang", reflow: "Chế độ đọc chữ", focus: "Toàn màn hình", ai: "Hỏi AI",
};
export const NOTEBOOK_TOOLS: Record<string, string> = {
  headings: "Tiêu đề H1–H3", marks: "Đậm, nghiêng, gạch", highlight: "Tô màu chữ nền", size: "Cỡ chữ", color: "Màu chữ",
  lists: "Danh sách", table: "Bảng", image: "Chèn ảnh", align: "Căn lề",
};

export interface Settings {
  name: string;
  // --- appearance ---
  themeId: string;
  custom: Partial<Palette>; // user overrides on top of the preset
  autoContrast: boolean;
  uiScale: number; // 0.9 .. 1.2
  uiFont: string;
  displayFont: string;
  readFontFamily: string;
  readingFont: number; // px for reading text
  readWeight: number; // 300..700
  lineHeight: number; // 1.3..2.2
  paraSpacing: number; // em
  readingWidthPx: number;
  readingMargin: number; // px
  readingBg: string; // READING_BGS id
  textAlign: "left" | "justify";
  autoFocusReader: boolean;
  // --- notebook ---
  defaultCover: string;
  defaultTemplate: TemplateKind;
  paperColor: string; // "" = from theme
  penColors: string[];
  penWidths: number[]; // thin / medium / thick
  highlightColors: string[];
  eraserSize: number; // index into ERASER_SIZES
  eraserMode: "partial" | "stroke";
  /** Distance between ruled lines / grid squares on note paper, in px of an 800px-wide page. */
  lineGap: number;
  /** Last colour, size and opacity chosen for each kind of pen. */
  brushes: Partial<Record<PenKind, { color: string; size: number; opacity: number }>>;
  /** Font size (px on an 800px page) and colour for new text boxes. */
  textBox: { size: number; color: string };
  // --- workspace ---
  density: "compact" | "comfortable" | "spacious";
  hiddenNav: string[];
  sidebarTagline: boolean;
  sidebarFooter: boolean;
  dashboard: DashWidget[];
  hiddenReaderTools: string[];
  hiddenNotebookTools: string[];
  sidebarCollapsed: boolean;
  // --- experience ---
  animations: boolean;
  sounds: boolean;
  soundVolume: number; // 0..1
  companionsEnabled: boolean;
  companionId: string; // "random" or companion id
  companionFrequency: "always" | "often" | "sometimes" | "rarely";
  companionLanguage: "vi" | "en" | "ko-mix";
  companionEvents: Record<CompanionEvent, boolean>;
  customMessages: string[];
  // --- study ---
  aiLanguage: "vi" | "en" | "bilingual";
  aiLevel: ExplainLevel;
  penOnly: boolean; // Apple Pencil draws, finger scrolls
  dailyGoalMinutes: number;
  backupReminderDays: number; // 0 = off
}

export const defaultSettings: Settings = {
  name: "",
  themeId: "ivory",
  custom: {},
  autoContrast: true,
  uiScale: 1,
  uiFont: "inter",
  displayFont: "cormorant",
  readFontFamily: "sourceserif",
  readingFont: 19,
  readWeight: 400,
  lineHeight: 1.72,
  paraSpacing: 0.85,
  readingWidthPx: 720,
  readingMargin: 28,
  readingBg: "theme",
  textAlign: "left",
  autoFocusReader: false,
  defaultCover: "espresso",
  defaultTemplate: "lined",
  paperColor: "",
  penColors: ["#2f201b", "#526b79", "#a35d44", "#4d6340", "#805b45", "#c5a66d"],
  penWidths: [1.6, 2.6, 4.5],
  highlightColors: ["#f2d675", "#bfe0b5", "#f5b8a8", "#b7d3e6", "#e4c8f0"],
  eraserSize: 1,
  eraserMode: "partial",
  lineGap: 24,
  brushes: {},
  textBox: { size: 20, color: "#2f201b" },
  density: "comfortable",
  hiddenNav: [],
  sidebarTagline: true,
  sidebarFooter: true,
  dashboard: [
    { id: "continue", visible: true, col: "main" },
    { id: "ai", visible: true, col: "main" },
    { id: "docs", visible: true, col: "main" },
    { id: "books", visible: true, col: "main" },
    { id: "today", visible: true, col: "side" },
    { id: "tasks", visible: true, col: "side" },
    { id: "revision", visible: true, col: "side" },
    { id: "activity", visible: true, col: "side" },
  ],
  hiddenReaderTools: [],
  hiddenNotebookTools: [],
  sidebarCollapsed: false,
  animations: true,
  sounds: false,
  soundVolume: 0.5,
  companionsEnabled: true,
  companionId: "random",
  companionFrequency: "sometimes",
  companionLanguage: "vi",
  companionEvents: { correct: true, incorrect: true, lesson: true, goal: true, milestone: true, streak: true },
  customMessages: [],
  aiLanguage: "vi",
  aiLevel: "standard",
  penOnly: true,
  dailyGoalMinutes: 45,
  backupReminderDays: 7,
};

/** Keys that belong to the look & feel (used by Theme Studio reset). */
export const APPEARANCE_KEYS: (keyof Settings)[] = [
  "themeId", "custom", "autoContrast", "uiScale", "uiFont", "displayFont", "readFontFamily", "readingFont", "readWeight",
  "lineHeight", "paraSpacing", "readingWidthPx", "readingMargin", "readingBg", "textAlign", "autoFocusReader", "paperColor",
];

/** Upgrades settings saved by older versions of the app. */
function migrate(raw: Record<string, unknown>): Partial<Settings> {
  const out = { ...raw } as Record<string, unknown>;
  if (typeof raw.theme === "string" && !raw.themeId) out.themeId = raw.theme === "night" ? "espresso" : raw.theme === "sepia" ? "beige" : "ivory";
  if (typeof raw.readingWidth === "string" && !raw.readingWidthPx) out.readingWidthPx = raw.readingWidth === "narrow" ? 600 : raw.readingWidth === "wide" ? 860 : 720;
  delete out.theme; delete out.readingWidth;
  // make sure newly added dashboard widgets appear for old saves
  if (Array.isArray(raw.dashboard)) {
    const have = new Set((raw.dashboard as DashWidget[]).map((w) => w.id));
    out.dashboard = [...(raw.dashboard as DashWidget[]), ...defaultSettings.dashboard.filter((w) => !have.has(w.id))];
  }
  if (raw.companionEvents) out.companionEvents = { ...defaultSettings.companionEvents, ...(raw.companionEvents as object) };
  return out as Partial<Settings>;
}

// Preferences are stored per profile so that a future multi-user version can give
// every account its own theme and settings. Today there is one local profile.
export const PROFILE_KEY = "active-profile";
export const DEFAULT_PROFILE = "me";
export const settingsKey = (profile: string) => `settings:${profile}`;

interface Ctx {
  settings: Settings;
  loaded: boolean;
  profile: string;
  update: (patch: Partial<Settings>) => void;
  replace: (next: Settings) => void;
}

const SettingsContext = createContext<Ctx>({ settings: defaultSettings, loaded: false, profile: DEFAULT_PROFILE, update: () => {}, replace: () => {} });

const LOCAL_MIRROR = "kd-settings-mirror";

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // Paint the saved theme immediately from a small localStorage mirror, then load the source of truth.
    try {
      const m = localStorage.getItem(LOCAL_MIRROR);
      if (m) setSettings({ ...defaultSettings, ...migrate(JSON.parse(m)) });
    } catch { /* ignore */ }
    (async () => {
      try {
        const p = ((await db.kv.get(PROFILE_KEY))?.value as string) || DEFAULT_PROFILE;
        setProfile(p);
        let row = await db.kv.get(settingsKey(p));
        if (!row) {
          const legacy = await db.kv.get("settings");
          if (legacy?.value) { row = { key: settingsKey(p), value: legacy.value }; await db.kv.put(row); }
        }
        if (row?.value) setSettings({ ...defaultSettings, ...migrate(row.value as Record<string, unknown>) });
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  useEffect(() => {
    applyAppearance(settings, document.documentElement);
    try { localStorage.setItem(LOCAL_MIRROR, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  const persist = useCallback((next: Settings) => { db.kv.put({ key: settingsKey(profile), value: next }); }, [profile]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      persist(next);
      return next;
    });
  }, [persist]);

  const replace = useCallback((next: Settings) => { setSettings(next); persist(next); }, [persist]);

  return <SettingsContext.Provider value={{ settings, loaded, profile, update, replace }}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);
