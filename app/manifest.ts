import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "MINE NOTE — A little space to learn big things",
    short_name: "Mine Note",
    description: "Không gian học tập và ghi chép cá nhân: tài liệu, sổ tay viết tay, AI Tutor, luyện tập.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#f4eee4",
    theme_color: "#f4eee4",
    lang: "vi",
    categories: ["education", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Tài liệu của tôi", url: "/documents", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Sổ tay của tôi", url: "/books", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Luyện tập", url: "/practice", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
