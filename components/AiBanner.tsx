"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { aiStatus } from "@/lib/ai";

export function useAiStatus() {
  const [s, setS] = useState<{ configured: boolean; model: string } | null>(null);
  useEffect(() => { aiStatus().then(setS); }, []);
  return s;
}

export default function AiBanner() {
  const s = useAiStatus();
  if (!s || s.configured) return null;
  return (
    <div className="notice warn" style={{ marginBottom: 16 }}>
      <KeyRound size={20} style={{ flexShrink: 0 }} />
      <div>
        <b>AI chưa được bật.</b> Các tính năng AI cần một khóa API Anthropic đặt trên máy chủ (không bao giờ nằm trong ứng dụng trên iPad).
        Mọi tính năng khác vẫn dùng bình thường. <Link href="/settings?tab=ai" style={{ color: "var(--mocha)", fontWeight: 600 }}>Xem cách cài đặt →</Link>
      </div>
    </div>
  );
}
