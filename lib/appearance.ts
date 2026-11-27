import { buildTokens, contrast, fontCss, presetOf, READING_BGS, UI_FONTS, READ_FONTS, DISPLAY_FONTS, type Palette } from "./theme";
import type { Settings } from "./settings";

export const VARS_MIRROR = "kd-theme-vars";

export function paletteOf(s: Pick<Settings, "themeId" | "custom" | "paperColor">): Palette {
  const base = presetOf(s.themeId).palette;
  const p = { ...base, ...s.custom } as Palette;
  // A custom background decides whether the theme is light or dark.
  if (s.custom?.bg) p.tone = contrast(s.custom.bg, "#ffffff") > 4.5 ? "dark" : "light";
  if (s.paperColor) p.paper = s.paperColor;
  return p;
}

/** Every CSS variable and data attribute derived from the settings. */
export function appearanceVars(s: Settings): { vars: Record<string, string>; attrs: Record<string, string> } {
  const pal = paletteOf(s);
  const vars = buildTokens(pal, s.autoContrast);
  const rb = READING_BGS.find((b) => b.id === s.readingBg)?.color ?? null;
  const readBg = rb ?? vars["--bg"];
  const readInk = rb ? (contrast("#2a1d18", readBg) >= contrast("#efe6da", readBg) ? "#2a1d18" : "#efe6da") : vars["--ink"];
  Object.assign(vars, {
    "--ui-scale": String(s.uiScale),
    "--font-ui": fontCss(UI_FONTS, s.uiFont),
    "--font-read": fontCss(READ_FONTS, s.readFontFamily),
    "--font-display": fontCss(DISPLAY_FONTS, s.displayFont),
    "--reading-font": `${s.readingFont}px`,
    "--read-weight": String(s.readWeight),
    "--read-lh": String(s.lineHeight),
    "--para-space": `${s.paraSpacing}em`,
    "--reading-width": `${s.readingWidthPx}px`,
    "--read-pad": `${s.readingMargin}px`,
    "--read-align": s.textAlign,
    "--read-bg": readBg,
    "--read-ink": readInk,
  });
  const attrs = { "data-tone": pal.tone, "data-density": s.density, "data-motion": s.animations ? "on" : "off" };
  return { vars, attrs };
}

export function applyAppearance(s: Settings, el: HTMLElement) {
  const { vars, attrs } = appearanceVars(s);
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (el === document.documentElement) {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", vars["--bg"]);
    try { localStorage.setItem(VARS_MIRROR, JSON.stringify({ vars, attrs })); } catch { /* ignore */ }
  }
}

/** Inline script for <head>: applies the last saved theme before React loads, so there is no flash. */
export const NO_FLASH_SCRIPT = `try{var t=JSON.parse(localStorage.getItem("${VARS_MIRROR}")||"null");if(t){var r=document.documentElement;for(var k in t.vars)r.style.setProperty(k,t.vars[k]);for(var a in t.attrs)r.setAttribute(a,t.attrs[a]);}}catch(e){}`;
