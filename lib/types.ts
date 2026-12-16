// Shared data types for The Knowledge Desk. All data lives in IndexedDB on the device.

export type DocType = "pdf" | "docx" | "pptx" | "image" | "txt" | "doc" | "ppt";
export type DocStatus = "processing" | "ready" | "unsupported" | "error";

export interface Folder {
  id: string;
  name: string;
  kind: "doc" | "book";
  createdAt: number;
}

export interface OutlineItem {
  title: string;
  page: number; // 0-based
  level: number;
}

export interface DocRecord {
  id: string;
  name: string;
  type: DocType;
  mime: string;
  size: number;
  folderId: string | null;
  category: string;
  tags: string[];
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
  pageCount: number;
  status: DocStatus;
  statusMessage?: string;
  bookmarks: number[];
  lastPage: number;
  thumbnail?: string; // small data URL
  outline?: OutlineItem[];
  ocrState?: "none" | "needed" | "done" | "partial";
  textChars?: number;
  /** Note pages (blank, lined, grid…) inserted between the file's own pages. */
  inserts?: InsertedPage[];
}

export interface InsertedPage {
  id: string;
  /** Shown after this original page index (-1 = before the first page). */
  after: number;
  template: TemplateKind;
  /** Annotation slot used for this page (>= INSERT_PAGE_BASE so it never clashes with real pages). */
  slot: number;
  /** Order among the note pages that follow the same original page (smaller first; missing = createdAt order). */
  pos?: number;
  createdAt: number;
}

export const INSERT_PAGE_BASE = 100000;

export interface StoredFile {
  id: string; // = doc id
  blob: Blob;
}

export interface DocPage {
  id: string; // `${docId}:${index}`
  docId: string;
  index: number;
  text: string;
  html?: string; // for docx / txt / pptx pages rendered as HTML
  ocr?: boolean;
  needsOcr?: boolean;
}

export interface InkPoint {
  x: number; // normalised by page width (0..1)
  y: number; // normalised by page width (can exceed 1 for tall pages)
  p: number; // pressure 0..1
}

/** pen = bút bi, fountain = bút mực, pencil = bút chì, marker = bút lông, highlighter = bút dạ quang. */
export type PenKind = "pen" | "fountain" | "pencil" | "marker" | "highlighter";

export interface Stroke {
  id: string;
  tool: PenKind;
  color: string;
  width: number; // relative to page width, x1000
  /** 0..1, missing = 1 (highlighter: missing = default highlighter strength). */
  opacity?: number;
  points: InkPoint[];
}

export interface NormRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextMark {
  id: string;
  style: "highlight" | "underline";
  color: string;
  rects: NormRect[];
  text: string;
}

export interface StickyNote {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  kind: "sticky" | "comment";
  open: boolean;
  createdAt: number;
  /** Sticky note size, normalised by page width (missing = default size). */
  w?: number;
  h?: number;
}

/** Typed text placed anywhere on a page. Position & width are normalised by page width. */
export interface TextBox {
  id: string;
  x: number;
  y: number;
  w: number;
  text: string;
  size: number; // font size in px on an 800px-wide page
  color: string;
  /** Background (highlight) colour behind the text; missing = none. */
  bg?: string;
  bold?: boolean;
}

/** A picture placed anywhere on a page (position & width normalised by page width). */
export interface PageImage {
  id: string;
  x: number;
  y: number;
  w: number;
  /** Height / width of the picture. */
  ar: number;
  src: string; // data URL (JPEG/PNG)
  /** Locked pictures stay put: no moving, resizing or deleting until unlocked. */
  locked?: boolean;
  createdAt: number;
}

/** A data table placed anywhere on a page (position & width normalised by page width). */
export interface PageTable {
  id: string;
  x: number;
  y: number;
  w: number;
  rows: string[][];
  /** First row drawn as a header. */
  header: boolean;
  /** Header / border accent colour. */
  accent: string;
  /** Text colour. */
  color?: string;
  createdAt: number;
}

export interface PageAnnotations {
  id: string; // `${docId}:${page}`
  docId: string;
  page: number;
  strokes: Stroke[];
  boxes?: TextBox[];
  marks: TextMark[];
  notes: StickyNote[];
  updatedAt: number;
}

export type TemplateKind = "blank" | "lined" | "dotted" | "grid" | "cornell" | "study";

export interface Notebook {
  id: string;
  title: string;
  cover: string; // cover id
  folderId: string | null;
  category: string;
  favorite: boolean;
  template: TemplateKind;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
}

export interface NotebookPage {
  id: string;
  notebookId: string;
  order: number;
  title: string;
  template: TemplateKind;
  content: unknown; // TipTap JSON
  text: string; // plain text for search & AI
  strokes: Stroke[];
  boxes?: TextBox[];
  notes?: StickyNote[];
  /** Pictures placed anywhere on the page (both typing and handwriting modes). */
  images?: PageImage[];
  /** Tables placed anywhere on the page. */
  tables?: PageTable[];
  height: number; // logical height (width is fixed at 800)
  cornellCue?: string;
  cornellSummary?: string;
  createdAt: number;
  updatedAt: number;
}

export type ResourceKind =
  | "summary"
  | "keyconcepts"
  | "definitions"
  | "comparison"
  | "formulas"
  | "mindmap"
  | "revision"
  | "terminology"
  | "relationships"
  | "examsheet"
  | "explanation";

export interface MindNode {
  label: string;
  note?: string;
  children?: MindNode[];
}

export interface SourceRef {
  id: string;
  kind: "doc" | "notebook";
  name: string;
}

export interface Resource {
  id: string;
  kind: ResourceKind;
  title: string;
  markdown?: string;
  mindmap?: { label: string; note?: string; children?: unknown[] }; // MindNode (kept shallow for Dexie typings)
  sources: SourceRef[];
  bookmarked: boolean;
  createdAt: number;
}

export interface Deck {
  id: string;
  title: string;
  description?: string;
  sources: SourceRef[];
  createdAt: number;
}

export interface Flashcard {
  id: string;
  deckId: string;
  front: string;
  back: string;
  concept: string;
  ease: number;
  interval: number; // days
  reps: number;
  lapses: number;
  due: number; // timestamp
  lastReviewed: number | null;
  createdAt: number;
}

export type QuestionType = "mcq" | "tf" | "fill" | "short" | "matching" | "calculation" | "case";

export interface QuizItem {
  type: QuestionType;
  question: string;
  options: string[]; // mcq options; matching: left items
  matchRight: string[]; // matching: right items (shuffled for display)
  answer: string; // mcq: option text; tf: "true"/"false"; fill/short/calc/case: model answer; matching: JSON array of right indices per left
  acceptable: string[]; // other accepted answers (fill), numeric tolerance for calc as "tol:0.01"
  explanation: string;
  concept: string;
  commonMistake: string;
  source: string; // e.g. "Lecture 3.pdf, p. 4"
}

export interface Quiz {
  id: string;
  title: string;
  kind: string; // e.g. "Chapter quiz", "Weak topics"
  items: QuizItem[];
  sources: SourceRef[];
  createdAt: number;
}

export interface Attempt {
  id: string;
  quizId: string;
  itemIndex: number;
  concept: string;
  question: string;
  type: QuestionType;
  correct: boolean;
  score: number; // 0..1
  userAnswer: string;
  feedback?: string;
  at: number;
}

export interface QuizResult {
  id: string;
  quizId: string;
  title: string;
  score: number; // 0..1
  total: number;
  at: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  sources?: ChunkRef[];
  at: number;
}

export interface ChunkRef {
  tag: string; // S1, S2…
  sourceId: string;
  kind: "doc" | "notebook";
  name: string;
  page: number; // 0-based page index (doc) or page order (notebook)
  pageLabel: string;
  text: string;
}

export interface Chat {
  id: string;
  title: string;
  messages: ChatMessage[];
  sourceIds: string[];
  level: ExplainLevel;
  createdAt: number;
  updatedAt: number;
}

export type ExplainLevel = "simple" | "standard" | "advanced";

export interface Activity {
  id?: number;
  type: string;
  label: string;
  refId?: string;
  at: number;
}

export interface StudyDay {
  date: string; // YYYY-MM-DD local
  seconds: number;
}

export interface Task {
  id: string;
  text: string;
  done: boolean;
  date: string; // YYYY-MM-DD
  createdAt: number;
}

export interface KV {
  key: string;
  value: unknown;
}
