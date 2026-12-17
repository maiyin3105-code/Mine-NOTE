"use client";
import { memo } from "react";
import type { TemplateKind } from "@/lib/types";
import { TEMPLATES } from "@/lib/notebooks";

/** Paper background (ruled, dotted, grid, Cornell…) for an 800px-wide page. `gap` = distance between lines. */
function PaperBg({ kind, h, gap = 24, top = 56 }: { kind: TemplateKind; h: number; gap?: number; top?: number }) {
  const line = "rgba(128, 91, 69, 0.18)";
  const style: React.CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none" };
  if (kind === "lined" || kind === "cornell" || kind === "study") {
    // a line sits a little under the middle of each text line (where handwriting rests)
    const drop = Math.max(1, Math.round(gap / 2 - 8));
    style.backgroundImage = `linear-gradient(to bottom, transparent 0 ${gap - 1}px, ${line} ${gap - 1}px ${gap}px)`;
    style.backgroundSize = `100% ${gap}px`;
    style.backgroundPosition = `0 ${-drop}px`;
    style.backgroundRepeat = "repeat-y";
    style.top = top;
  } else if (kind === "dotted") {
    style.backgroundImage = `radial-gradient(circle, rgba(128,91,69,.32) 1.1px, transparent 1.3px)`;
    style.backgroundSize = `${gap}px ${gap}px`;
    style.backgroundPosition = `${gap / 2}px ${gap / 2}px`;
  } else if (kind === "grid") {
    style.backgroundImage = `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px)`;
    style.backgroundSize = `${gap}px ${gap}px`;
  }
  return (
    <div className="tpl" style={{ height: h }}>
      <div style={style} />
      {kind === "study" && <div style={{ position: "absolute", top: 0, bottom: 0, left: 48, width: 1, background: "rgba(163, 93, 68, 0.25)" }} />}
      {kind === "cornell" && (
        <>
          <div style={{ position: "absolute", top: 0, bottom: 170, left: 230, width: 1.5, background: "rgba(128,91,69,.35)" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 170, height: 1.5, background: "rgba(128,91,69,.35)" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 169, background: "#fffdf8" }} />
          <span className="cornell-h" style={{ left: 24, top: 24 }}>Gợi ý · Cues</span>
          <span className="cornell-h" style={{ left: 254, top: 24 }}>Ghi chép · Notes</span>
          <span className="cornell-h" style={{ left: 32, bottom: 140 }}>Tóm tắt · Summary</span>
        </>
      )}
    </div>
  );
}

export const LINE_GAPS = [{ v: 20, label: "Rất hẹp" }, { v: 24, label: "Hẹp" }, { v: 28, label: "Vừa" }, { v: 32, label: "Rộng" }];

/** Grid of paper templates with a small preview, for choosing a new page. */
export function TemplateGrid({ value, onPick }: { value?: TemplateKind; onPick: (t: TemplateKind) => void }) {
  return (
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))", gap: 10 }}>
      {TEMPLATES.map((t) => (
        <button key={t.id} className={`tpl-card ${value === t.id ? "on" : ""}`} onClick={() => onPick(t.id)}>
          <div className="tpl-thumb" style={{ background: `${tplBg[t.id]}, #fffdf8` }} />
          <b className="small">{t.name}</b><span className="tiny muted">{t.desc}</span>
        </button>
      ))}
    </div>
  );
}


/** Small CSS previews of each template (thumbnails). */
export const tplBg: Record<string, string> = {
  blank: "none",
  lined: "repeating-linear-gradient(transparent 0 9px, rgba(82,107,121,.25) 9px 10px)",
  dotted: "radial-gradient(rgba(82,107,121,.4) 1px, transparent 1.2px) 0 0 / 10px 10px",
  grid: "linear-gradient(rgba(82,107,121,.18) 1px, transparent 1px) 0 0 / 10px 10px, linear-gradient(90deg, rgba(82,107,121,.18) 1px, transparent 1px) 0 0 / 10px 10px",
  cornell: "linear-gradient(90deg, transparent 32%, rgba(128,91,69,.35) 32%, rgba(128,91,69,.35) 33%, transparent 33%), linear-gradient(transparent 78%, rgba(128,91,69,.35) 78%, rgba(128,91,69,.35) 80%, transparent 80%)",
  study: "linear-gradient(90deg, transparent 12%, rgba(163,93,68,.3) 12%, rgba(163,93,68,.3) 13%, transparent 13%), repeating-linear-gradient(transparent 0 9px, rgba(82,107,121,.2) 9px 10px)",
};

// skip redrawing when nothing it shows has changed (e.g. while writing by hand)
export default memo(PaperBg);
