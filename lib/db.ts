import Dexie, { type Table } from "dexie";
import type {
  Activity, Attempt, Chat, Deck, DocPage, DocRecord, Flashcard, Folder, KV, Notebook,
  NotebookPage, PageAnnotations, Quiz, QuizResult, Resource, StoredFile, StudyDay, Task,
} from "./types";

export class DeskDB extends Dexie {
  folders!: Table<Folder, string>;
  documents!: Table<DocRecord, string>;
  files!: Table<StoredFile, string>;
  docPages!: Table<DocPage, string>;
  annotations!: Table<PageAnnotations, string>;
  notebooks!: Table<Notebook, string>;
  pages!: Table<NotebookPage, string>;
  resources!: Table<Resource, string>;
  decks!: Table<Deck, string>;
  cards!: Table<Flashcard, string>;
  quizzes!: Table<Quiz, string>;
  attempts!: Table<Attempt, string>;
  results!: Table<QuizResult, string>;
  chats!: Table<Chat, string>;
  activity!: Table<Activity, number>;
  studyDays!: Table<StudyDay, string>;
  tasks!: Table<Task, string>;
  kv!: Table<KV, string>;

  constructor() {
    super("knowledge-desk");
    this.version(1).stores({
      folders: "id, kind, name",
      documents: "id, name, type, folderId, favorite, lastOpenedAt, updatedAt, createdAt",
      files: "id",
      docPages: "id, docId, index",
      annotations: "id, docId, page",
      notebooks: "id, title, folderId, favorite, lastOpenedAt, updatedAt, createdAt",
      pages: "id, notebookId, order, updatedAt",
      resources: "id, kind, createdAt, bookmarked",
      decks: "id, createdAt",
      cards: "id, deckId, due",
      quizzes: "id, createdAt",
      attempts: "id, quizId, concept, at, correct",
      results: "id, quizId, at",
      chats: "id, updatedAt",
      activity: "++id, type, at",
      studyDays: "date",
      tasks: "id, date, done",
      kv: "key",
    });
  }
}

export const db = new DeskDB();

export const uid = () =>
  (typeof crypto !== "undefined" && "randomUUID" in crypto)
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function logActivity(type: string, label: string, refId?: string) {
  try {
    await db.activity.add({ type, label, refId, at: Date.now() });
  } catch {
    /* activity log is best effort */
  }
}
