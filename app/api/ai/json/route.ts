import { errorMessage, extraParams, getClient, GROUNDING_RULES, languageRule, levelRule, MODEL, notConfigured, type Lang, type Level } from "@/lib/server/ai";

export const runtime = "nodejs";
export const maxDuration = 60;

type Src = { tag: string; name: string; pageLabel: string; text: string };
interface Body {
  task: "quiz" | "flashcards" | "mindmap" | "grade";
  sources?: Src[];
  language: Lang;
  level: Level;
  // quiz
  count?: number;
  types?: string[];
  focus?: string;
  weak?: string[];
  // grade
  question?: string;
  modelAnswer?: string;
  userAnswer?: string;
  qtype?: string;
}

const str = { type: "string" };
const strArr = { type: "array", items: str };

const QUIZ_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "items"],
  properties: {
    title: str,
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "question", "options", "matchRight", "answer", "acceptable", "explanation", "concept", "commonMistake", "source"],
        properties: {
          type: { type: "string", enum: ["mcq", "tf", "fill", "short", "matching", "calculation", "case"] },
          question: str, options: strArr, matchRight: strArr, answer: str, acceptable: strArr,
          explanation: str, concept: str, commonMistake: str, source: str,
        },
      },
    },
  },
};

const CARDS_SCHEMA = {
  type: "object", additionalProperties: false, required: ["title", "cards"],
  properties: {
    title: str,
    cards: { type: "array", items: { type: "object", additionalProperties: false, required: ["front", "back", "concept"], properties: { front: str, back: str, concept: str } } },
  },
};

const leaf = { type: "object", additionalProperties: false, required: ["label", "note"], properties: { label: str, note: str } };
const lvl2 = { type: "object", additionalProperties: false, required: ["label", "note", "children"], properties: { label: str, note: str, children: { type: "array", items: leaf } } };
const lvl1 = { type: "object", additionalProperties: false, required: ["label", "note", "children"], properties: { label: str, note: str, children: { type: "array", items: lvl2 } } };
const MINDMAP_SCHEMA = { type: "object", additionalProperties: false, required: ["label", "note", "children"], properties: { label: str, note: str, children: { type: "array", items: lvl1 } } };

const GRADE_SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["score", "verdict", "feedback", "correctAnswer", "concept", "commonMistake", "review"],
  properties: {
    score: { type: "number" },
    verdict: { type: "string", enum: ["correct", "partial", "incorrect"] },
    feedback: str, correctAnswer: str, concept: str, commonMistake: str, review: str,
  },
};

const TYPE_HELP = `Question types and how to fill fields:
- mcq: 4 options in "options"; "answer" = the exact text of the correct option.
- tf: options ["Đúng","Sai"] (or ["True","False"] in English); answer "true" or "false".
- fill: question contains "____" for the blank; answer = the missing word/phrase; "acceptable" = other correct spellings/synonyms.
- short: short-answer question; answer = a model answer of 1–3 sentences.
- matching: "options" = 4–5 terms, "matchRight" = their matching definitions IN THE SAME ORDER (item i matches item i); answer = "".
- calculation: a numeric problem using the formulas in the sources; answer = the final number only (no units, use . for decimals); explanation = the full worked solution step by step.
- case: a short realistic case study scenario + question; answer = a model answer (3–6 sentences).
Unused array fields = []. Unused strings = "".
"source" = where it comes from, e.g. "Chương 3.pdf, tr. 12" (use the document name and page label from the sources).
"concept" = a short concept name (2–5 words) used to track mastery; reuse the same name for the same concept.
"explanation" = why the answer is correct, in 2–4 sentences. "commonMistake" = the typical mistake students make here.`;

function sourcesBlock(s?: Src[]) {
  return s?.length ? `<sources>\n${s.map((x) => `[${x.tag}] ${x.name} — ${x.pageLabel}\n${x.text}`).join("\n\n---\n\n")}\n</sources>` : "<sources>(none)</sources>";
}

export async function POST(req: Request) {
  const client = getClient();
  if (!client) return notConfigured();
  const b = (await req.json()) as Body;
  let schema: object;
  let user: string;
  const base = [languageRule(b.language), levelRule(b.level), GROUNDING_RULES].join("\n\n");
  let system = `You create study material for a university student's private study app, strictly based on their own materials.\n\n${base}`;

  if (b.task === "quiz") {
    schema = QUIZ_SCHEMA;
    const count = Math.min(Math.max(b.count ?? 8, 3), 20);
    user = `${sourcesBlock(b.sources)}\n\nCreate ${count} practice questions from these sources.\nAllowed types: ${(b.types?.length ? b.types : ["mcq", "tf", "fill", "short"]).join(", ")} — mix them.\n${b.focus ? `Focus: ${b.focus}\n` : ""}${b.weak?.length ? `The student is weak at these concepts — target them first and vary the angle: ${b.weak.join("; ")}\n` : ""}Questions must be answerable from the sources. Vary difficulty from easy to challenging.\n\n${TYPE_HELP}`;
  } else if (b.task === "flashcards") {
    schema = CARDS_SCHEMA;
    const count = Math.min(Math.max(b.count ?? 15, 5), 40);
    user = `${sourcesBlock(b.sources)}\n\nCreate ${count} flashcards for spaced repetition covering the most important terms, definitions, formulas and concepts.\nFront: a term or a short question. Back: a concise answer (1–3 sentences; formulas in plain text or simple LaTeX). Keep English technical terms with a Vietnamese explanation when the language is Vietnamese.\n${b.focus ? `Focus: ${b.focus}\n` : ""}"concept" = 2–5 word concept name. "title" = a short deck title.`;
  } else if (b.task === "mindmap") {
    schema = MINDMAP_SCHEMA;
    user = `${sourcesBlock(b.sources)}\n\nBuild a mind map of these materials. Root = the main topic. 3–7 main branches, each with 2–5 sub-branches, optional third level. Labels: 1–5 words. "note": one short line (may be "").${b.focus ? `\nFocus: ${b.focus}` : ""}`;
  } else if (b.task === "grade") {
    schema = GRADE_SCHEMA;
    system = `You are a fair, encouraging university tutor marking a student's answer.\n\n${languageRule(b.language)}\nScore 0–1 (1 = fully correct, 0.5 = partially). Judge meaning, not wording. If the student's answer is blank or off-topic, score 0.`;
    user = `${sourcesBlock(b.sources)}\n\nQuestion type: ${b.qtype}\nQuestion: ${b.question}\nModel answer: ${b.modelAnswer}\nStudent's answer: ${b.userAnswer}\n\nMark the answer. "feedback": explain what is right and what is missing or wrong (2–4 sentences, kind tone). "correctAnswer": the correct answer. "concept": the underlying concept. "commonMistake": the typical mistake. "review": what the student should review next (1 sentence).`;
  } else {
    return Response.json({ error: "bad_request", message: "Tác vụ không hợp lệ." }, { status: 400 });
  }

  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system,
      messages: [{ role: "user", content: user }],
      output_config: { effort: b.task === "grade" ? "low" : "medium", format: { type: "json_schema", schema: schema as { [k: string]: unknown } } },
      ...extraParams(),
    });
    if (res.stop_reason === "refusal") return Response.json({ error: "refusal", message: "AI đã từ chối yêu cầu này." }, { status: 422 });
    const text = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
    try {
      return Response.json({ data: JSON.parse(text) });
    } catch {
      return Response.json({ error: "parse", message: res.stop_reason === "max_tokens" ? "Kết quả quá dài, hãy giảm số câu hỏi." : "AI trả về dữ liệu không đọc được. Thử lại." }, { status: 502 });
    }
  } catch (e) {
    const { status, message } = errorMessage(e);
    return Response.json({ error: "api", message }, { status });
  }
}
