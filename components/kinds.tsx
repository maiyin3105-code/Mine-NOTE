import { Sparkles, Layers, Network, Sigma, BookMarked, Star, ScrollText } from "lucide-react";
import type { ResourceKind } from "@/lib/types";

export const KIND_INFO: Record<ResourceKind, { label: string; icon: React.ReactNode }> = {
  summary: { label: "Tóm tắt chương", icon: <ScrollText size={16} /> },
  keyconcepts: { label: "Khái niệm chính", icon: <Star size={16} /> },
  definitions: { label: "Định nghĩa", icon: <BookMarked size={16} /> },
  comparison: { label: "Bảng so sánh", icon: <Layers size={16} /> },
  formulas: { label: "Bảng công thức", icon: <Sigma size={16} /> },
  mindmap: { label: "Sơ đồ tư duy", icon: <Network size={16} /> },
  revision: { label: "Ghi chú ôn tập", icon: <ScrollText size={16} /> },
  terminology: { label: "Thuật ngữ Anh–Việt", icon: <BookMarked size={16} /> },
  relationships: { label: "Quan hệ khái niệm", icon: <Network size={16} /> },
  examsheet: { label: "Đề cương ôn thi", icon: <ScrollText size={16} /> },
  explanation: { label: "Giải thích AI Tutor", icon: <Sparkles size={16} /> },
};

