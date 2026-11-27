"use client";
import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { COMPANIONS, companionDataUrl } from "./companions";

/** Returns id -> image URL (user upload if present, otherwise the original illustration). */
export function useCompanionImages() {
  const rows = useLiveQuery(() => db.kv.where("key").startsWith("companion-img:").toArray(), []);
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    const made: string[] = [];
    const map: Record<string, string> = {};
    for (const c of COMPANIONS) map[c.id] = companionDataUrl(c);
    for (const r of rows ?? []) {
      const id = r.key.replace("companion-img:", "");
      if (r.value instanceof Blob) {
        const u = URL.createObjectURL(r.value);
        made.push(u);
        map[id] = u;
      }
    }
    setUrls(map);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [rows]);
  return urls;
}
