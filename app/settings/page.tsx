"use client";
import { useEffect, useState } from "react";
import { Palette, NotebookPen, LayoutDashboard, Sparkles, GraduationCap, Database } from "lucide-react";
import ThemeStudio from "@/components/settings/ThemeStudio";
import NotebookPrefs from "@/components/settings/NotebookPrefs";
import WorkspacePrefs from "@/components/settings/WorkspacePrefs";
import ExperiencePrefs from "@/components/settings/ExperiencePrefs";
import StudyPrefs from "@/components/settings/StudyPrefs";
import DataPrefs from "@/components/settings/DataPrefs";

const TABS = [
  { id: "my-space", label: "Giao diện", icon: Palette },
  { id: "notebook", label: "Sổ tay & bút", icon: NotebookPen },
  { id: "workspace", label: "Không gian làm việc", icon: LayoutDashboard },
  { id: "experience", label: "Trải nghiệm", icon: Sparkles },
  { id: "study", label: "Học tập & AI", icon: GraduationCap },
  { id: "data", label: "Dữ liệu & ứng dụng", icon: Database },
] as const;
type TabId = (typeof TABS)[number]["id"];
const LEGACY: Record<string, TabId> = { companions: "experience", ai: "study", backup: "data" };

export default function SettingsPage() {
  const [tab, setTab] = useState<TabId>("my-space");
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("tab");
    const h = location.hash.slice(1);
    const raw = q ?? h;
    const t = (LEGACY[raw] ?? raw) as TabId;
    if (TABS.some((x) => x.id === t)) setTab(t);
  }, []);
  const go = (t: TabId) => { setTab(t); history.replaceState(null, "", `/settings?tab=${t}`); window.scrollTo({ top: 0 }); };

  return (
    <div className="content" style={{ maxWidth: tab === "my-space" ? 1180 : 920 }}>
      <div className="page-head" style={{ marginBottom: 14 }}>
        <div className="grow">
          <div className="eyebrow">My Space — Make it yours</div>
          <h1>Không gian của tôi</h1>
          <p className="lede" style={{ marginBottom: 0 }}>Chỉnh MINE NOTE theo ý bạn.</p>
        </div>
      </div>
      <nav className="set-tabs" aria-label="Mục cài đặt">
        {TABS.map((t) => { const I = t.icon; return <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => go(t.id)} aria-current={tab === t.id}><I size={16} /> {t.label}</button>; })}
      </nav>
      {tab === "my-space" && <ThemeStudio />}
      {tab === "notebook" && <NotebookPrefs />}
      {tab === "workspace" && <WorkspacePrefs />}
      {tab === "experience" && <ExperiencePrefs />}
      {tab === "study" && <StudyPrefs />}
      {tab === "data" && <DataPrefs />}
      <p className="tiny muted" style={{ textAlign: "center", marginTop: 24 }}>MINE NOTE · A little space to learn big things.</p>
    </div>
  );
}
