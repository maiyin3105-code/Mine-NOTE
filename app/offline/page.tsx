"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { WifiOff, FileText, BookOpen } from "lucide-react";
import { db } from "@/lib/db";
import type { DocRecord, Notebook } from "@/lib/types";

/** Shown by the service worker when a page has never been opened online. */
export default function OfflinePage() {
  const [items, setItems] = useState<{ docs: DocRecord[]; books: Notebook[] }>({ docs: [], books: [] });
  const [cached, setCached] = useState<Set<string>>(new Set());
  useEffect(() => {
    (async () => {
      const [docs, books] = await Promise.all([db.documents.toArray(), db.notebooks.toArray()]);
      setItems({ docs, books });
      if ("caches" in window) {
        const set = new Set<string>();
        for (const name of await caches.keys()) {
          const c = await caches.open(name);
          for (const r of await c.keys()) set.add(new URL(r.url).pathname);
        }
        setCached(set);
      }
    })();
  }, []);
  const docs = items.docs.filter((d) => cached.has(`/documents/${d.id}`));
  const books = items.books.filter((b) => cached.has(`/books/${b.id}`));
  return (
    <div className="content" style={{ maxWidth: 760 }}>
      <div className="page-head"><div className="grow"><div className="eyebrow">Offline</div><h1>Bạn đang ngoại tuyến</h1>
        <p className="lede">Trang này chưa từng được mở khi có mạng nên chưa có sẵn. Những mục dưới đây đã được lưu để dùng offline.</p></div></div>
      <div className="card pad-l">
        <div className="card-title"><WifiOff size={18} /> Mở được khi offline</div>
        {docs.length + books.length === 0 && <p className="soft small">Chưa có mục nào. Khi có mạng, mở ứng dụng một lần để MINE NOTE tự chuẩn bị.</p>}
        {docs.map((d) => <Link key={d.id} href={`/documents/${d.id}`} className="list-row"><FileText size={16} /> {d.name}</Link>)}
        {books.map((b) => <Link key={b.id} href={`/books/${b.id}`} className="list-row"><BookOpen size={16} /> {b.title}</Link>)}
      </div>
    </div>
  );
}
