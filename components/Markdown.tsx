"use client";
import { Children, isValidElement, memo, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { BookMarked, Lightbulb, FlaskConical, Sigma, StickyNote, AlertTriangle, Briefcase, ListChecks, Globe, HelpCircle, ChevronRight } from "lucide-react";

const CALLOUTS: Record<string, { cls: string; label: string; icon: ReactNode }> = {
  DEFINITION: { cls: "definition", label: "Định nghĩa", icon: <BookMarked size={13} /> },
  KEY: { cls: "key", label: "Khái niệm then chốt", icon: <Lightbulb size={13} /> },
  EXAMPLE: { cls: "example", label: "Ví dụ", icon: <FlaskConical size={13} /> },
  FORMULA: { cls: "formula", label: "Công thức", icon: <Sigma size={13} /> },
  NOTE: { cls: "note", label: "Lưu ý", icon: <StickyNote size={13} /> },
  WARNING: { cls: "warning", label: "Lỗi thường gặp", icon: <AlertTriangle size={13} /> },
  CASE: { cls: "case", label: "Tình huống", icon: <Briefcase size={13} /> },
  SUMMARY: { cls: "summary", label: "Tóm tắt", icon: <ListChecks size={13} /> },
  OUTSIDE: { cls: "outside", label: "Kiến thức bổ sung — không có trong tài liệu của bạn", icon: <Globe size={13} /> },
  CHECK: { cls: "check", label: "Kiểm tra hiểu bài", icon: <HelpCircle size={13} /> },
};

function prep(md: string) {
  return md
    // ==keyword== → highlight marker link
    .replace(/==([^=\n]{1,80})==/g, (_, t) => `[${t}](#kw)`)
    // [S1], [S1, S3] → citation links
    .replace(/\[(S\d+(?:\s*[,;]\s*S\d+)*)\]/g, (_, g: string) => g.split(/\s*[,;]\s*/).map((t) => `[${t}](#cite-${t})`).join(""));
}

function textOf(node: ReactNode): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
}

const Inner = memo(function Inner({ md, onCite }: { md: string; onCite?: (tag: string) => void }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex]}
      components={{
        a({ href, children }) {
          if (href === "#kw") return <mark>{children}</mark>;
          if (href?.startsWith("#cite-")) {
            const tag = href.slice(6);
            return <button type="button" className="cite" onClick={() => onCite?.(tag)} title="Xem nguồn">{tag}</button>;
          }
          return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
        },
        blockquote({ children }) {
          const kids = Children.toArray(children).filter((c) => !(typeof c === "string" && !c.trim()));
          const first = kids[0];
          const txt = textOf(first);
          const m = txt.match(/^\s*\[!([A-Z]+)\]\s*/);
          if (m && CALLOUTS[m[1]]) {
            const c = CALLOUTS[m[1]];
            // first paragraph: strip marker; remaining text of that line is the title
            const firstKids = isValidElement(first) ? Children.toArray((first.props as { children?: ReactNode }).children) : [];
            const cleaned: ReactNode[] = [];
            let stripped = false;
            for (const k of firstKids) {
              if (!stripped && typeof k === "string") {
                cleaned.push(k.replace(/^\s*\[![A-Z]+\]\s*/, ""));
                stripped = true;
              } else cleaned.push(k);
            }
            const hasTitle = cleaned.some((k) => (typeof k === "string" ? k.trim() : true));
            return (
              <div className={`kblock ${c.cls}`}>
                <div className="k-label">{c.icon}{c.label}</div>
                {hasTitle && <p style={{ fontWeight: 600 }}>{cleaned}</p>}
                {kids.slice(1)}
              </div>
            );
          }
          return <blockquote>{children}</blockquote>;
        },
      }}
    >
      {md}
    </ReactMarkdown>
  );
});

/** Renders AI / study content with knowledge blocks, citations and collapsible "##" sections. */
export default function Markdown({ text, onCite, collapsible = true, className = "prose" }: { text: string; onCite?: (tag: string) => void; collapsible?: boolean; className?: string }) {
  const md = prep(text);
  if (!collapsible) return <div className={className}><Inner md={md} onCite={onCite} /></div>;
  // split by level-2 headings into collapsible sections
  const lines = md.split("\n");
  const sections: { title: string | null; body: string[] }[] = [{ title: null, body: [] }];
  let inCode = false;
  for (const l of lines) {
    if (/^```/.test(l)) inCode = !inCode;
    const h = !inCode && l.match(/^##\s+(.+)/);
    if (h) sections.push({ title: h[1], body: [] });
    else sections[sections.length - 1].body.push(l);
  }
  return (
    <div className={className}>
      {sections.map((s, i) =>
        s.title === null ? (
          s.body.join("\n").trim() ? <Inner key={i} md={s.body.join("\n")} onCite={onCite} /> : null
        ) : (
          <details key={i} className="section-fold" open>
            <summary><ChevronRight size={18} className="chev" /><Inner md={s.title} onCite={onCite} /></summary>
            <div className="fold-body"><Inner md={s.body.join("\n")} onCite={onCite} /></div>
          </details>
        ),
      )}
    </div>
  );
}
