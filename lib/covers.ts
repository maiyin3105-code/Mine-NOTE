// Patterned notebook covers: ready-made designs and the user's own ("design:{json}").

export type PatternKind =
  | "none" | "dots" | "stripes" | "gingham" | "checker" | "grid" | "zigzag" | "waves" | "hearts" | "stars"
  | "flowers" | "leaves" | "triangles" | "confetti" | "clouds" | "rainbow";

export interface CoverDesign {
  /** Pattern drawn over the background. */
  p: PatternKind;
  /** Background colour. */
  bg: string;
  /** Second background colour for a gradient (optional). */
  bg2?: string;
  /** Pattern colour. */
  fg: string;
  /** Pattern size, 0.5..2.5 (1 = normal). */
  s?: number;
  /** Pattern strength 0.1..1 (1 = solid). */
  o?: number;
  /** Title colour; missing = picked automatically from the background. */
  ink?: string;
  /** Your own photo as the cover (data URL). */
  img?: string;
}

export const PATTERNS: { id: PatternKind; name: string }[] = [
  { id: "none", name: "Trơn" },
  { id: "dots", name: "Chấm bi" },
  { id: "stripes", name: "Sọc chéo" },
  { id: "gingham", name: "Caro" },
  { id: "checker", name: "Bàn cờ" },
  { id: "grid", name: "Ô lưới" },
  { id: "zigzag", name: "Zigzag" },
  { id: "waves", name: "Sóng" },
  { id: "hearts", name: "Trái tim" },
  { id: "stars", name: "Ngôi sao" },
  { id: "flowers", name: "Hoa" },
  { id: "leaves", name: "Lá" },
  { id: "triangles", name: "Tam giác" },
  { id: "confetti", name: "Confetti" },
  { id: "clouds", name: "Mây" },
  { id: "rainbow", name: "Cầu vồng" },
];

const hex6 = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : "#888888");

export function luminance(hex: string) {
  const n = parseInt(hex6(hex).slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** One SVG tile, repeated. `w`,`h` = tile size before scaling. */
function tile(w: number, h: number, inner: string, s: number) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${inner}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0 / ${Math.round(w * s)}px ${Math.round(h * s)}px repeat`;
}

/** CSS `background` for a design (pattern layer(s) first, then the base). */
export function designBg(d: CoverDesign): string {
  const bg = hex6(d.bg);
  const base = d.bg2 ? `linear-gradient(160deg, ${bg}, ${hex6(d.bg2)})` : bg;
  if (d.img) return `url("${d.img}") center / cover no-repeat, ${base}`;
  const s = Math.min(2.5, Math.max(0.5, d.s ?? 1));
  const o = Math.min(1, Math.max(0.1, d.o ?? 1));
  const fg = hex6(d.fg);
  const mix = `color-mix(in srgb, ${fg} ${Math.round(o * 100)}%, transparent)`;
  const px = (n: number) => `${Math.round(n * s)}px`;
  const op = `fill='${fg}' fill-opacity='${o}'`;
  const st = `stroke='${fg}' stroke-opacity='${o}'`;
  switch (d.p) {
    case "none": return base;
    case "dots":
      return `radial-gradient(${mix} 22%, transparent 23%) 0 0 / ${px(28)} ${px(28)}, radial-gradient(${mix} 22%, transparent 23%) ${px(14)} ${px(14)} / ${px(28)} ${px(28)}, ${base}`;
    case "stripes":
      return `repeating-linear-gradient(45deg, ${mix} 0 ${px(8)}, transparent ${px(8)} ${px(20)}), ${base}`;
    case "gingham": {
      const half = `color-mix(in srgb, ${fg} ${Math.round(o * 45)}%, transparent)`;
      return `linear-gradient(90deg, ${half} 50%, transparent 50%) 0 0 / ${px(30)} ${px(30)}, linear-gradient(${half} 50%, transparent 50%) 0 0 / ${px(30)} ${px(30)}, ${base}`;
    }
    case "checker":
      return `conic-gradient(${mix} 25%, transparent 0 50%, ${mix} 0 75%, transparent 0) 0 0 / ${px(36)} ${px(36)}, ${base}`;
    case "grid":
      return `linear-gradient(${mix} 1.5px, transparent 1.5px) 0 0 / ${px(22)} ${px(22)}, linear-gradient(90deg, ${mix} 1.5px, transparent 1.5px) 0 0 / ${px(22)} ${px(22)}, ${base}`;
    case "zigzag":
      return `${tile(40, 20, `<path d='M0 15 L10 5 L20 15 L30 5 L40 15' fill='none' ${st} stroke-width='4' stroke-linejoin='round'/>`, s)}, ${base}`;
    case "waves":
      return `${tile(60, 24, `<path d='M0 12 C 15 0, 15 0, 30 12 S 45 24, 60 12' fill='none' ${st} stroke-width='3.5'/>`, s)}, ${base}`;
    case "hearts":
      return `${tile(48, 48, `<path ${op} d='M12 20c-3-5-11-3-9 3 1 4 9 9 9 9s8-5 9-9c2-6-6-8-9-3z'/><path ${op} transform='translate(24 24)' d='M12 20c-3-5-11-3-9 3 1 4 9 9 9 9s8-5 9-9c2-6-6-8-9-3z'/>`, s)}, ${base}`;
    case "stars": {
      const star = (x: number, y: number, r: number) => {
        const pts: string[] = [];
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * 0.45 : r; pts.push(`${(x + rr * Math.cos(a)).toFixed(1)},${(y + rr * Math.sin(a)).toFixed(1)}`); }
        return `<polygon ${op} points='${pts.join(" ")}'/>`;
      };
      return `${tile(60, 60, `${star(14, 15, 9)}${star(44, 42, 7)}<circle ${op} cx='44' cy='12' r='1.6'/><circle ${op} cx='12' cy='46' r='1.8'/><circle ${op} cx='30' cy='30' r='1.2'/>`, s)}, ${base}`;
    }
    case "flowers": {
      const fl = (x: number, y: number, r: number) =>
        [0, 72, 144, 216, 288].map((a) => `<ellipse ${op} cx='${x}' cy='${y - r}' rx='${r * 0.55}' ry='${r * 0.9}' transform='rotate(${a} ${x} ${y})'/>`).join("") +
        `<circle cx='${x}' cy='${y}' r='${r * 0.45}' fill='#ffe27a'/>`;
      return `${tile(64, 64, `${fl(16, 18, 8)}${fl(48, 48, 7)}`, s)}, ${base}`;
    }
    case "leaves":
      return `${tile(56, 56, `<path ${op} d='M8 30 C 8 14, 22 8, 30 8 C 30 22, 22 30, 8 30 Z'/><path ${op} d='M36 50 C 36 38, 46 32, 52 32 C 52 44, 46 50, 36 50 Z'/>`, s)}, ${base}`;
    case "triangles":
      return `${tile(40, 36, `<polygon ${op} points='0,36 20,0 40,36'/>`, s)}, ${base}`;
    case "confetti":
      return `${tile(70, 70, [
        `<rect ${op} x='8' y='10' width='10' height='4' rx='2' transform='rotate(30 13 12)'/>`,
        `<circle fill='#7fc8f8' fill-opacity='${o}' cx='50' cy='14' r='3.5'/>`,
        `<rect fill='#ffd166' fill-opacity='${o}' x='34' y='40' width='11' height='4' rx='2' transform='rotate(-40 39 42)'/>`,
        `<circle ${op} cx='16' cy='52' r='3'/>`,
        `<rect fill='#8ce99a' fill-opacity='${o}' x='54' y='54' width='9' height='4' rx='2' transform='rotate(70 58 56)'/>`,
        `<circle fill='#ff8fab' fill-opacity='${o}' cx='34' cy='22' r='2.4'/>`,
      ].join(""), s)}, ${base}`;
    case "clouds":
      return `${tile(90, 60, `<g ${op}><circle cx='22' cy='22' r='9'/><circle cx='33' cy='18' r='12'/><circle cx='45' cy='23' r='8'/><rect x='20' y='22' width='28' height='9' rx='4.5'/></g><g ${op}><circle cx='66' cy='48' r='6'/><circle cx='74' cy='45' r='8'/><circle cx='82' cy='49' r='5.5'/><rect x='64' y='48' width='20' height='6' rx='3'/></g>`, s)}, ${base}`;
    case "rainbow":
      return `repeating-linear-gradient(135deg, #ff8a8a 0 ${px(14)}, #ffc078 ${px(14)} ${px(28)}, #ffe066 ${px(28)} ${px(42)}, #8ce99a ${px(42)} ${px(56)}, #74c0fc ${px(56)} ${px(70)}, #b197fc ${px(70)} ${px(84)})`;
  }
  return base;
}

export function designInk(d: CoverDesign) {
  if (d.ink) return d.ink;
  if (d.img) return "#ffffff";
  const l = d.bg2 ? (luminance(d.bg) + luminance(d.bg2)) / 2 : luminance(d.bg);
  return l > 0.6 ? "#3a2620" : "#fffaf3";
}

/** Ready-made colourful patterned covers. */
export const PATTERN_COVERS: { id: string; name: string; d: CoverDesign }[] = [
  { id: "pat-strawberry", name: "Kẹo dâu", d: { p: "dots", bg: "#f7a8c0", fg: "#ffffff", o: 0.85 } },
  { id: "pat-ocean", name: "Biển xanh", d: { p: "waves", bg: "#5ab0e6", bg2: "#2c6fb0", fg: "#ffffff", o: 0.55 } },
  { id: "pat-picnic", name: "Caro picnic", d: { p: "gingham", bg: "#fff6f0", fg: "#e3584f", o: 1 } },
  { id: "pat-mint", name: "Bạc hà", d: { p: "stripes", bg: "#9fe3c7", fg: "#ffffff", o: 0.7 } },
  { id: "pat-night", name: "Trời sao", d: { p: "stars", bg: "#2b2d6e", bg2: "#5a3d91", fg: "#ffd86b", o: 1 } },
  { id: "pat-garden", name: "Vườn hoa", d: { p: "flowers", bg: "#fff1c9", fg: "#f28fad", o: 1 } },
  { id: "pat-love", name: "Trái tim", d: { p: "hearts", bg: "#ffd6e0", fg: "#ff5c8a", o: 0.9 } },
  { id: "pat-sunset", name: "Hoàng hôn", d: { p: "zigzag", bg: "#ffb35c", bg2: "#ff5e7e", fg: "#ffffff", o: 0.45 } },
  { id: "pat-leaf", name: "Lá non", d: { p: "leaves", bg: "#dff3cf", fg: "#5aa35a", o: 0.85 } },
  { id: "pat-party", name: "Confetti", d: { p: "confetti", bg: "#fffaf0", fg: "#ff7aa2", o: 1 } },
  { id: "pat-chess", name: "Bàn cờ", d: { p: "checker", bg: "#ffffff", fg: "#2f2a2e", o: 0.9 } },
  { id: "pat-lemon", name: "Chanh vàng", d: { p: "triangles", bg: "#ffe58a", fg: "#f29e4c", o: 0.55 } },
  { id: "pat-blueprint", name: "Ô lưới", d: { p: "grid", bg: "#3d6fb6", fg: "#ffffff", o: 0.35 } },
  { id: "pat-sky", name: "Bầu trời", d: { p: "clouds", bg: "#a7dcf7", bg2: "#d8f0ff", fg: "#ffffff", o: 1 } },
  { id: "pat-rainbow", name: "Cầu vồng", d: { p: "rainbow", bg: "#ffffff", fg: "#ffffff", ink: "#3a2620" } },
  { id: "pat-lavender", name: "Oải hương", d: { p: "dots", bg: "#c9b6ef", bg2: "#a58bd9", fg: "#ffffff", s: 0.6, o: 0.7 } },
];

export const DESIGN_PREFIX = "design:";

export function parseDesign(cover: string): CoverDesign | null {
  if (!cover?.startsWith(DESIGN_PREFIX)) return null;
  try {
    const d = JSON.parse(cover.slice(DESIGN_PREFIX.length)) as CoverDesign;
    return d && typeof d.bg === "string" ? d : null;
  } catch { return null; }
}

export const encodeDesign = (d: CoverDesign) => DESIGN_PREFIX + JSON.stringify(d);

/** The design behind any cover id that has one (ready-made pattern or your own). */
export function designOf(cover: string): CoverDesign | null {
  return parseDesign(cover) ?? PATTERN_COVERS.find((c) => c.id === cover)?.d ?? null;
}
