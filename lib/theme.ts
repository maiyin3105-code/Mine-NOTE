// Theme engine: a small palette (8–10 colours) is expanded into the full set of
// CSS custom properties the design system uses. Presets and user-chosen colours
// go through the same path, and text contrast is checked (and optionally fixed)
// against WCAG ratios so custom themes stay readable.

export interface Palette {
  tone: "light" | "dark";
  bg: string; // page background
  surface: string; // cards, panels
  ink: string; // primary text
  inkSoft: string; // secondary text
  accent: string; // buttons, links, active states
  accent2: string; // decorative accent (rules, progress, icons)
  strong: string; // emphasised UI (selected chips, user chat bubble)
  cool: string; // cool secondary accent (focus, links in prose)
  highlight: string; // keyword / text highlight colour
  paper: string; // notebook paper
}

export interface ThemePreset { id: string; name: string; desc: string; palette: Palette }

export const THEME_PRESETS: ThemePreset[] = [
  { id: "ivory", name: "Ivory & Mocha", desc: "Bản gốc: ấm, học thuật", palette: { tone: "light", bg: "#f4eee4", surface: "#fbf8f2", ink: "#3a2620", inkSoft: "#6b4e40", accent: "#805b45", accent2: "#c5a66d", strong: "#4b3028", cool: "#526b79", highlight: "#c5a66d", paper: "#fffdf8" } },
  { id: "pink", name: "Soft Pink", desc: "Hồng phấn dịu mắt", palette: { tone: "light", bg: "#f8eef0", surface: "#fffafb", ink: "#3d2a2f", inkSoft: "#6b4f57", accent: "#a5606f", accent2: "#d9a3ae", strong: "#5a3440", cool: "#6f6690", highlight: "#f0b3c2", paper: "#fffafb" } },
  { id: "beige", name: "Warm Beige", desc: "Giấy cũ, ấm áp", palette: { tone: "light", bg: "#efe4d0", surface: "#f7efdf", ink: "#3a2a1e", inkSoft: "#66503c", accent: "#86603d", accent2: "#c9a66b", strong: "#4e3826", cool: "#5a6f62", highlight: "#e0c27a", paper: "#fbf5e8" } },
  { id: "espresso", name: "Espresso Dark", desc: "Tối, đỡ chói ban đêm", palette: { tone: "dark", bg: "#221a17", surface: "#2e2420", ink: "#efe6da", inkSoft: "#d5c1a4", accent: "#c5a66d", accent2: "#c5a66d", strong: "#d5c1a4", cool: "#8fb0c2", highlight: "#c5a66d", paper: "#efe7da" } },
  { id: "sage", name: "Sage Green", desc: "Xanh lá dịu, tĩnh lặng", palette: { tone: "light", bg: "#eef1ea", surface: "#fafbf7", ink: "#25302a", inkSoft: "#4c5a50", accent: "#56705a", accent2: "#a8b88f", strong: "#33443a", cool: "#55707d", highlight: "#c4d8a4", paper: "#fbfcf8" } },
  { id: "blue", name: "Soft Blue", desc: "Xanh nhạt, tập trung", palette: { tone: "light", bg: "#edf2f6", surface: "#f9fbfd", ink: "#1f2c38", inkSoft: "#4a5b6a", accent: "#466a88", accent2: "#9db7cc", strong: "#2b4257", cool: "#5b6f94", highlight: "#b5d1e6", paper: "#fbfdff" } },
  { id: "mono", name: "Minimal Monochrome", desc: "Đen trắng tối giản", palette: { tone: "light", bg: "#f4f4f3", surface: "#ffffff", ink: "#1b1b1b", inkSoft: "#4d4d4d", accent: "#2a2a2a", accent2: "#9a9a9a", strong: "#111111", cool: "#4d4d4d", highlight: "#dcdcdc", paper: "#ffffff" } },
];

export const presetOf = (id: string) => THEME_PRESETS.find((t) => t.id === id) ?? THEME_PRESETS[0];

export const PALETTE_FIELDS: { key: keyof Omit<Palette, "tone">; label: string; desc: string }[] = [
  { key: "bg", label: "Nền", desc: "Màu nền chính của ứng dụng" },
  { key: "surface", label: "Bề mặt", desc: "Thẻ, bảng, khung" },
  { key: "ink", label: "Chữ chính", desc: "Nội dung, tiêu đề" },
  { key: "inkSoft", label: "Chữ phụ", desc: "Mô tả, chú thích" },
  { key: "accent", label: "Màu nhấn", desc: "Nút chính, liên kết, công tắc" },
  { key: "accent2", label: "Màu trang trí", desc: "Đường kẻ, biểu tượng, thanh tiến độ" },
  { key: "strong", label: "Màu đậm", desc: "Mục đang chọn, bong bóng chat" },
  { key: "highlight", label: "Tô sáng từ khóa", desc: "Từ khóa trong bài AI và trang xem trước" },
  { key: "paper", label: "Giấy sổ tay", desc: "Nền trang sổ tay" },
];

// ---------- colour maths ----------
type RGB = [number, number, number];
export function hexToRgb(hex: string): RGB {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbToHex = ([r, g, b]: RGB) => "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
export const isHex = (s: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s.trim());
/** Mix a toward b by t (0..1). */
export function mix(a: string, b: string, t: number) {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}
export const rgba = (hex: string, a: number) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };
function lum(hex: string) {
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a: string, b: string) {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** Moves fg toward black or white (whichever increases contrast) until it reaches `min` against bg. */
export function ensureContrast(fg: string, bg: string, min: number) {
  if (contrast(fg, bg) >= min) return fg;
  const target = lum(bg) > 0.4 ? "#000000" : "#ffffff";
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const c = mix(fg, target, t);
    if (contrast(c, bg) >= min) return c;
  }
  return target;
}
const bestOn = (bg: string, light = "#ffffff", dark = "#1a1412") => (contrast(light, bg) >= contrast(dark, bg) ? light : dark);

export interface ContrastCheck { label: string; ratio: number; min: number; ok: boolean }
export function checkPalette(p: Palette): ContrastCheck[] {
  const rows: [string, string, string, number][] = [
    ["Chữ chính trên nền", p.ink, p.bg, 7],
    ["Chữ chính trên bề mặt", p.ink, p.surface, 7],
    ["Chữ phụ trên bề mặt", p.inkSoft, p.surface, 4.5],
    ["Chữ trên nút chính", bestOn(p.accent), p.accent, 4.5],
    ["Màu nhấn trên bề mặt", p.accent, p.surface, 3],
  ];
  return rows.map(([label, a, b, min]) => { const ratio = contrast(a, b); return { label, ratio, min, ok: ratio >= min }; });
}

/** Returns a copy of the palette with text colours nudged to meet the contrast targets. */
export function fixContrast(p: Palette): Palette {
  const ink = ensureContrast(ensureContrast(p.ink, p.bg, 7), p.surface, 7);
  const inkSoft = ensureContrast(ensureContrast(p.inkSoft, p.surface, 4.5), p.bg, 4.5);
  let accent = ensureContrast(p.accent, p.surface, 3);
  if (contrast(bestOn(accent), accent) < 4.5) accent = ensureContrast(accent, bestOn(accent), 4.5);
  return { ...p, ink, inkSoft, accent };
}

/** Expands a palette into every CSS variable the stylesheet reads. */
export function buildTokens(p0: Palette, autoContrast = true): Record<string, string> {
  const p = autoContrast ? fixContrast(p0) : p0;
  const dark = p.tone === "dark";
  const tint = (c: string, t: number) => mix(p.bg, c, t);
  const inkMute = ensureContrast(mix(p.inkSoft, p.bg, 0.3), p.surface, 3.2);
  const onStrong = bestOn(p.strong, "#ffffff", dark ? "#1a1412" : p.bg);
  return {
    "--bg": p.bg,
    "--bg-soft": mix(p.bg, p.ink, dark ? 0.05 : 0.035),
    "--surface": p.surface,
    "--surface-2": mix(p.surface, p.bg, 0.55),
    "--ink": p.ink,
    "--ink-soft": p.inkSoft,
    "--ink-mute": inkMute,
    "--line": mix(p.bg, p.ink, dark ? 0.14 : 0.1),
    "--line-strong": mix(p.bg, p.ink, dark ? 0.24 : 0.18),
    "--accent": p.accent,
    "--accent-ink": bestOn(p.accent),
    "--focus": p.cool,
    // legacy brand names used throughout the stylesheet
    "--espresso": p.strong,
    "--ivory": onStrong,
    "--mocha": p.accent,
    "--gold": p.accent2,
    "--beige": mix(p.accent2, p.bg, 0.35),
    "--slate": p.cool,
    "--silver": mix(p.cool, p.bg, 0.5),
    "--hl": rgba(p.highlight, dark ? 0.45 : 0.5),
    "--paper": p.paper,
    "--paper-line": rgba(mix(p.cool, p.paper, 0.2), 0.22),
    "--c-def-bg": tint(p.accent, 0.08), "--c-def-bar": p.accent,
    "--c-key-bg": tint(p.accent2, 0.14), "--c-key-bar": p.accent2,
    "--c-ex-bg": tint(p.cool, 0.09), "--c-ex-bar": p.cool,
    "--c-formula-bg": tint(p.strong, 0.06), "--c-formula-bar": p.strong,
    "--c-note-bg": tint(p.inkSoft, 0.06), "--c-note-bar": mix(p.inkSoft, p.bg, 0.4),
    "--c-warn-bg": tint("#b05a3c", 0.1), "--c-warn-bar": "#a35d44",
    "--c-case-bg": tint("#6f7d63", 0.1), "--c-case-bar": "#6f7d63",
    "--c-sum-bg": tint(p.accent2, 0.1), "--c-sum-bar": mix(p.accent2, p.accent, 0.4),
    "--c-out-bg": tint(p.cool, 0.07), "--c-out-bar": mix(p.cool, p.bg, 0.3),
    "--k-label": ensureContrast(mix(p.accent2, p.ink, 0.35), tint(p.accent2, 0.14), 4.5),
    "--shadow-s": `0 1px 2px ${dark ? "rgba(0,0,0,.25)" : rgba(p.strong, 0.06)}`,
    "--shadow": `0 2px 10px ${dark ? "rgba(0,0,0,.3)" : rgba(p.strong, 0.07)}`,
    "--shadow-l": `0 12px 32px ${dark ? "rgba(0,0,0,.45)" : rgba(p.strong, 0.12)}`,
    "--sel": rgba(p.accent2, 0.35),
  };
}

// ---------- fonts ----------
export interface FontOption { id: string; name: string; css: string; note?: string }
export const UI_FONTS: FontOption[] = [
  { id: "inter", name: "Inter", css: "var(--ff-ui), system-ui, sans-serif", note: "Gọn, hiện đại" },
  { id: "bevietnam", name: "Be Vietnam Pro", css: "var(--ff-bvp), system-ui, sans-serif", note: "Thiết kế cho tiếng Việt" },
  { id: "nunito", name: "Nunito", css: "var(--ff-nunito), system-ui, sans-serif", note: "Tròn, thân thiện" },
  { id: "system", name: "Phông hệ thống (SF Pro)", css: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif", note: "Giống iPadOS" },
];
export const READ_FONTS: FontOption[] = [
  { id: "sourceserif", name: "Source Serif 4", css: "var(--ff-read), Georgia, serif", note: "Mặc định, dễ đọc lâu" },
  { id: "literata", name: "Literata", css: "var(--ff-literata), Georgia, serif", note: "Thiết kế cho sách điện tử" },
  { id: "lora", name: "Lora", css: "var(--ff-lora), Georgia, serif", note: "Mềm mại" },
  { id: "merriweather", name: "Merriweather", css: "var(--ff-merri), Georgia, serif", note: "Đậm, rõ trên màn hình" },
  { id: "notoserif", name: "Noto Serif", css: "var(--ff-noto), Georgia, serif", note: "Dấu tiếng Việt rất rõ" },
  { id: "bevietnam", name: "Be Vietnam Pro", css: "var(--ff-bvp), system-ui, sans-serif", note: "Không chân" },
  { id: "inter", name: "Inter", css: "var(--ff-ui), system-ui, sans-serif", note: "Không chân" },
  { id: "system", name: "New York / hệ thống", css: "ui-serif, Georgia, serif", note: "Có sẵn trên iPad" },
];
export const DISPLAY_FONTS: FontOption[] = [
  { id: "cormorant", name: "Cormorant Garamond", css: "var(--ff-display), Georgia, serif", note: "Sang trọng (mặc định)" },
  { id: "playfair", name: "Playfair Display", css: "var(--ff-playfair), Georgia, serif", note: "Tạp chí" },
  { id: "lora", name: "Lora", css: "var(--ff-lora), Georgia, serif", note: "Ấm áp" },
  { id: "bevietnam", name: "Be Vietnam Pro", css: "var(--ff-bvp), system-ui, sans-serif", note: "Hiện đại" },
];
export const fontCss = (list: FontOption[], id: string) => (list.find((f) => f.id === id) ?? list[0]).css;

export const READING_BGS: { id: string; name: string; color: string | null }[] = [
  { id: "theme", name: "Theo chủ đề", color: null },
  { id: "paper", name: "Giấy ngà", color: "#fbf6ec" },
  { id: "white", name: "Trắng", color: "#ffffff" },
  { id: "sepia", name: "Sepia", color: "#f1e4cc" },
  { id: "mint", name: "Xanh bạc hà", color: "#e9f2ea" },
  { id: "gray", name: "Xám dịu", color: "#e9e9e7" },
  { id: "dark", name: "Tối", color: "#1f1a17" },
];
