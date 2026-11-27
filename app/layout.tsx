import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Source_Serif_4, Inter, Be_Vietnam_Pro, Nunito, Literata, Lora, Merriweather, Noto_Serif, Playfair_Display } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import AppShell from "@/components/AppShell";
import { NO_FLASH_SCRIPT } from "@/lib/appearance";

// Default fonts are preloaded; the optional ones in My Space are only downloaded when chosen.
const display = Cormorant_Garamond({ subsets: ["latin", "vietnamese"], weight: ["500", "600", "700"], variable: "--ff-display", display: "swap" });
const read = Source_Serif_4({ subsets: ["latin", "vietnamese"], style: ["normal", "italic"], variable: "--ff-read", display: "swap" });
const ui = Inter({ subsets: ["latin", "vietnamese"], variable: "--ff-ui", display: "swap" });
const bvp = Be_Vietnam_Pro({ subsets: ["latin", "vietnamese"], weight: ["300", "400", "500", "600", "700"], variable: "--ff-bvp", display: "swap", preload: false });
const nunito = Nunito({ subsets: ["latin", "vietnamese"], variable: "--ff-nunito", display: "swap", preload: false });
const literata = Literata({ subsets: ["latin", "vietnamese"], variable: "--ff-literata", display: "swap", preload: false });
const lora = Lora({ subsets: ["latin", "vietnamese"], variable: "--ff-lora", display: "swap", preload: false });
const merri = Merriweather({ subsets: ["latin", "vietnamese"], variable: "--ff-merri", display: "swap", preload: false });
const noto = Noto_Serif({ subsets: ["latin", "vietnamese"], variable: "--ff-noto", display: "swap", preload: false });
const playfair = Playfair_Display({ subsets: ["latin", "vietnamese"], variable: "--ff-playfair", display: "swap", preload: false });

const fontVars = [display, read, ui, bvp, nunito, literata, lora, merri, noto, playfair].map((f) => f.variable).join(" ");

export const metadata: Metadata = {
  title: "MINE NOTE",
  description: "A little space to learn big things. Không gian học tập và ghi chép cá nhân.",
  applicationName: "MINE NOTE",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Mine Note", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  other: { "mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F4EEE4",
};

// iPad splash screens (apple-touch-startup-image) for portrait and landscape.
const SPLASH = [
  { w: 820, h: 1180, file: "ipad-air-portrait" },
  { w: 1180, h: 820, file: "ipad-air-landscape" },
  { w: 834, h: 1194, file: "ipad-pro11-portrait" },
  { w: 1194, h: 834, file: "ipad-pro11-landscape" },
  { w: 810, h: 1080, file: "ipad-portrait" },
  { w: 1080, h: 810, file: "ipad-landscape" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={fontVars} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_SCRIPT }} />
        {SPLASH.map((s) => (
          <link key={s.file} rel="apple-touch-startup-image" href={`/splash/${s.file}.png`}
            media={`(device-width: ${Math.min(s.w, s.h)}px) and (device-height: ${Math.max(s.w, s.h)}px) and (-webkit-device-pixel-ratio: 2) and (orientation: ${s.w < s.h ? "portrait" : "landscape"})`} />
        ))}
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
