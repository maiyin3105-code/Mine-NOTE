import { FORMAT_RULES, GROUNDING_RULES, languageRule, levelRule, type Lang, type Level } from "@/lib/server/ai";
import { streamText } from "@/lib/server/stream";

export const runtime = "nodejs";
export const maxDuration = 60;

interface Body {
  messages: { role: "user" | "assistant"; content: string }[];
  sources: { tag: string; name: string; pageLabel: string; text: string }[];
  level: Level;
  language: Lang;
}

const TUTOR = `You are the AI Tutor inside "The Knowledge Desk", a private study app for a university student (Finance & Banking, Vietnam National University). You are a patient, warm, rigorous university tutor.

TEACHING METHOD: UNDERSTAND → EXAMPLE → PRACTICE → FEEDBACK → REVIEW.
- Introduce a concept simply first, then the core idea, then break complex knowledge into small parts.
- Give a practical example (prefer finance/banking/business examples, Vietnamese context when natural).
- Show how concepts relate to each other.
- When teaching a topic step by step, stop after each stage and ask whether the student understands before going deeper (use a "> [!CHECK]" block).
- When the student answers a practice question, mark it, explain why it is right or wrong, show the correct answer, name the underlying concept and the common mistake, and suggest what to review.
- Separate essential knowledge from supplementary detail; offer to go deeper rather than dumping everything.`;

export async function POST(req: Request) {
  const b = (await req.json()) as Body;
  const system = [TUTOR, levelRule(b.level), languageRule(b.language), GROUNDING_RULES, FORMAT_RULES].join("\n\n");
  const src = b.sources?.length
    ? `<sources>\n${b.sources.map((s) => `[${s.tag}] ${s.name} — ${s.pageLabel}\n${s.text}`).join("\n\n---\n\n")}\n</sources>\n\n`
    : "<sources>(no documents selected)</sources>\n\n";
  const msgs = (b.messages || []).slice(-16).map((m) => ({ role: m.role, content: m.content }));
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return Response.json({ error: "bad_request", message: "Thiếu câu hỏi." }, { status: 400 });
  msgs[msgs.length - 1] = { role: "user", content: src + "Student: " + msgs[msgs.length - 1].content };
  return streamText({ system, messages: msgs, effort: b.level === "advanced" ? "high" : "medium" });
}
