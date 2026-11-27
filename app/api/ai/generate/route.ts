import { FORMAT_RULES, GROUNDING_RULES, languageRule, levelRule, type Lang, type Level } from "@/lib/server/ai";
import { streamText } from "@/lib/server/stream";

export const runtime = "nodejs";
export const maxDuration = 60;

const KIND: Record<string, string> = {
  summary: "a chapter summary: the big picture first (3–4 sentences), then one short section per main idea, then a SUMMARY block.",
  keyconcepts: "a list of the key concepts. For each: a heading, a one-line plain explanation, why it matters, and how it links to other concepts.",
  definitions: "a glossary of important definitions. Use one DEFINITION block per term, in the order they appear in the source.",
  comparison: "comparison tables of concepts that are easy to confuse (e.g. similar methods, ratios, theories). Add a 'how to tell them apart' line under each table.",
  formulas: "a formula sheet: each formula in LaTeX ($$…$$), what each symbol means, when to use it, and a mini worked example with numbers.",
  revision: "concise revision notes: essential points only, grouped by topic, with WARNING blocks for common mistakes.",
  terminology: "an English↔Vietnamese terminology table (columns: English term | Tiếng Việt | Short meaning | Source page).",
  relationships: "a concept relationship map in text: list the main concepts, then the relationships as bullet lines in the form 'A → (relationship) → B', grouped by theme, then a short explanation of the overall structure.",
  examsheet: "an exam review sheet: likely exam topics, must-know definitions and formulas, typical question types with a short model approach for each, and a final checklist.",
};

interface Body { kind: string; title: string; sources: { tag: string; name: string; pageLabel: string; text: string }[]; level: Level; language: Lang; focus?: string }

export async function POST(req: Request) {
  const b = (await req.json()) as Body;
  const what = KIND[b.kind];
  if (!what) return Response.json({ error: "bad_request", message: "Loại tài liệu không hợp lệ." }, { status: 400 });
  const system = [
    "You turn a university student's own course materials into concise, well-structured study resources for The Knowledge Desk. Accuracy over length.",
    levelRule(b.level), languageRule(b.language), GROUNDING_RULES, FORMAT_RULES,
  ].join("\n\n");
  const src = `<sources>\n${b.sources.map((s) => `[${s.tag}] ${s.name} — ${s.pageLabel}\n${s.text}`).join("\n\n---\n\n")}\n</sources>`;
  const user = `${src}\n\nCreate ${what}\nTitle it "# ${b.title}". Cite the source tags. Keep it concise and easy to scan.${b.focus ? `\nFocus especially on: ${b.focus}` : ""}`;
  return streamText({ system, messages: [{ role: "user", content: user }], effort: "medium", maxTokens: 16000 });
}
