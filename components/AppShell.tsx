"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  Home, FileText, BookOpen, GraduationCap, FlaskConical, Library, BarChart3, Settings as SettingsIcon,
  Menu, ChevronRight, ChevronLeft,
} from "lucide-react";
import { SettingsProvider, useSettings } from "@/lib/settings";
import StudyTracker from "./StudyTracker";
import CompanionHost from "./CompanionHost";
import PwaManager from "./PwaManager";

const NAV = [
  { href: "/", label: "Trang chủ", en: "Home", icon: Home },
  { href: "/documents", label: "Tài liệu của tôi", en: "My Documents", icon: FileText },
  { href: "/books", label: "Sổ tay của tôi", en: "My Books", icon: BookOpen },
  { href: "/tutor", label: "AI Tutor", en: "AI Tutor", icon: GraduationCap },
  { href: "/practice", label: "Luyện tập", en: "Study & Practice Lab", icon: FlaskConical },
  { href: "/library", label: "Smart Library", en: "Smart Library", icon: Library },
  { href: "/progress", label: "Tiến độ", en: "My Progress", icon: BarChart3 },
  { href: "/settings", label: "My Space", en: "Settings & personalization", icon: SettingsIcon },
];

interface ShellCtx {
  setTitle: (t: string | null) => void;
  focus: boolean;
  setFocus: (v: boolean) => void;
}
const Ctx = createContext<ShellCtx>({ setTitle: () => {}, focus: false, setFocus: () => {} });

/** Pages call this to show their own title in the breadcrumb. */
export function usePageTitle(title: string | null | undefined) {
  const { setTitle } = useContext(Ctx);
  useEffect(() => {
    setTitle(title ?? null);
    return () => setTitle(null);
  }, [title, setTitle]);
}
export function useFocusMode() {
  const { focus, setFocus } = useContext(Ctx);
  return { focus, setFocus };
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const { settings, update } = useSettings();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    // Ask the browser to keep our IndexedDB data (avoids eviction on iPad Safari).
    navigator.storage?.persist?.().catch(() => {});
  }, []);

  const section = NAV.slice(1).find((n) => pathname.startsWith(n.href)) ?? NAV[0];
  const deep = pathname.split("/").filter(Boolean).length > 1;
  const collapsed = settings.sidebarCollapsed;

  const toggleMenu = () => {
    if (typeof window !== "undefined" && window.innerWidth >= 1024 && !focus) update({ sidebarCollapsed: !collapsed });
    else setOpen((o) => !o);
  };

  return (
    <Ctx.Provider value={{ setTitle, focus, setFocus }}>
      <div className={`shell ${focus ? "focus-mode" : ""} ${collapsed ? "collapsed-shell" : ""}`}>
        <aside className={`sidebar ${open ? "open" : ""} ${collapsed ? "collapsed" : ""}`} aria-label="Điều hướng chính">
          <div className="brand">
            <div className="brand-title">MINE<br />NOTE</div>
            {settings.sidebarTagline && <div className="brand-sub">A little space to learn big things</div>}
            <div className="row between" style={{ marginTop: 12 }}>
              <div className="brand-rule" style={{ marginTop: 0 }} />
              <button className="btn icon small ghost only-desk" onClick={() => update({ sidebarCollapsed: true })} aria-label="Thu gọn menu" title="Thu gọn menu"><ChevronLeft size={18} /></button>
            </div>
          </div>
          <nav className="nav">
            {NAV.filter((n) => n.href === "/" || n.href === "/settings" || !settings.hiddenNav.includes(n.href)).map((n) => {
              const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
              const Icon = n.icon;
              return (
                <Link key={n.href} href={n.href} className={`nav-item ${active ? "active" : ""}`} title={n.en}>
                  <Icon size={19} strokeWidth={1.7} />
                  <span>{n.label}</span>
                </Link>
              );
            })}
          </nav>
          {settings.sidebarFooter && <div className="nav-foot">
            <span>Dữ liệu được lưu trên thiết bị này.</span>
            <Link href="/settings?tab=data" style={{ color: "var(--mocha)", fontWeight: 600 }}>Sao lưu dữ liệu →</Link>
          </div>}
        </aside>
        <div className={`scrim ${open ? "open" : ""}`} onClick={() => setOpen(false)} />
        <div className="main">
          <header className={`topbar ${scrolled ? "scrolled" : ""}`}>
            <button className="btn icon ghost menu-btn" onClick={toggleMenu} aria-label="Mở menu"><Menu size={21} /></button>
            {deep && (
              <Link href={section.href} className="btn icon ghost" aria-label="Quay lại"><ChevronLeft size={22} /></Link>
            )}
            <div className="crumbs">
              {pathname === "/" ? (
                <span className="here">Trang chủ</span>
              ) : (
                <>
                  <Link href={section.href} className={title ? "" : "here"}>{section.label}</Link>
                  {title && (<><ChevronRight size={14} /><span className="here">{title}</span></>)}
                </>
              )}
            </div>
            <div className="grow" />
            <div id="topbar-slot" className="row" />
          </header>
          {/* All data lives in IndexedDB on the device, so pages render on the client only. */}
          {mounted ? children : <div className="content"><span className="spinner" style={{ marginTop: 40 }} /></div>}
        </div>
      </div>
      <StudyTracker />
      <CompanionHost />
      <PwaManager />
    </Ctx.Provider>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <SettingsProvider>
      <Shell>{children}</Shell>
    </SettingsProvider>
  );
}
