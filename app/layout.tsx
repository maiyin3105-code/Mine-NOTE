import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Source_Serif_4, Inter } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import AppShell from "@/components/AppShell";

const display = Cormorant_Garamond({ subsets: ["latin", "vietnamese"], weight: ["500", "600", "700"], variable: "--ff-display", display: "swap" });
const read = Source_Serif_4({ subsets: ["latin", "vietnamese"], weight: ["400", "600", "700"], style: ["normal", "italic"], variable: "--ff-read", display: "swap" });
const ui = Inter({ subsets: ["latin", "vietnamese"], variable: "--ff-ui", display: "swap" });

export const metadata: Metadata = {
  title: "The Knowledge Desk",
  description: "A little space to learn big things.",
  appleWebApp: { capable: true, title: "Knowledge Desk", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/apple-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F4EEE4",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${display.variable} ${read.variable} ${ui.variable}`}>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
