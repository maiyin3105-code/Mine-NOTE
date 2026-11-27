"use client";
import { useSettings } from "@/lib/settings";
import { ERASER_SIZES } from "./InkLayer";

/** Eraser size and mode, shown in the toolbar while the eraser is selected. */
export default function EraserOptions() {
  const { settings: s, update } = useSettings();
  return (
    <>
      <span className="sep" />
      {ERASER_SIZES.map((e, i) => (
        <button key={e.label} className={`btn icon small ${s.eraserSize === i ? "on" : "ghost"}`} onClick={() => update({ eraserSize: i })} aria-label={`Tẩy ${e.label}`} title={`Tẩy ${e.label}`}>
          <span style={{ width: 6 + i * 6, height: 6 + i * 6, borderRadius: "50%", border: "1.5px solid currentColor", display: "block" }} />
        </button>
      ))}
      <div className="seg" style={{ marginLeft: 4 }}>
        <button className={s.eraserMode === "partial" ? "on" : ""} onClick={() => update({ eraserMode: "partial" })} title="Lướt đến đâu xóa đến đó">Từng phần</button>
        <button className={s.eraserMode === "stroke" ? "on" : ""} onClick={() => update({ eraserMode: "stroke" })} title="Chạm vào nét nào xóa cả nét đó">Cả nét</button>
      </div>
    </>
  );
}
