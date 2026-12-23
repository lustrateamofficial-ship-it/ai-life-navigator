// Книги в резервной копии. В файл идут название, автор, портрет и тексты отрывков; смысловые векторы не берём
// (они большие и пересчитываются сами после восстановления). Чистые функции разбора вынесены отдельно, чтобы их
// можно было проверить без базы.
import type { Passage } from "../../backend/src/services/ai/bookSearch";
import { allPassages, listBooks, saveBook, type BookMeta } from "./bookStore";
import { newId } from "./mentor";

export interface BackupBook {
  title: string;
  author: string;
  addedAt: number;
  voice: string;
  voiceEdited: boolean;
  passages: Array<{ chapter: string; text: string }>;
}

export const BOOKS_BACKUP_KEY = "books";

export function packBooks(metas: BookMeta[], passages: Passage[]): BackupBook[] {
  const by = new Map<string, Passage[]>();
  for (const p of passages) {
    const l = by.get(p.bookId) ?? [];
    l.push(p);
    by.set(p.bookId, l);
  }
  return metas.map((m) => ({
    title: m.title,
    author: m.author,
    addedAt: m.addedAt,
    voice: m.voice,
    voiceEdited: m.voiceEdited,
    passages: (by.get(m.id) ?? []).sort((a, b) => a.idx - b.idx).map((p) => ({ chapter: p.chapter, text: p.text })),
  }));
}

// Проверка того, что пришло из файла: файл могут редактировать вручную или это копия старой версии.
export function cleanBackupBooks(raw: unknown): BackupBook[] {
  if (!Array.isArray(raw)) return [];
  const out: BackupBook[] = [];
  for (const b of raw) {
    if (!b || typeof b !== "object") continue;
    const o = b as Record<string, unknown>;
    const title = typeof o.title === "string" ? o.title.trim().slice(0, 300) : "";
    const list = Array.isArray(o.passages) ? o.passages : [];
    const passages = list
      .filter((p): p is { chapter?: unknown; text: string } => !!p && typeof (p as any).text === "string" && (p as any).text.trim().length >= 20)
      .map((p) => ({ chapter: typeof p.chapter === "string" ? p.chapter.slice(0, 300) : "", text: p.text }));
    if (!title || passages.length === 0) continue;
    out.push({
      title,
      author: typeof o.author === "string" ? o.author.slice(0, 300) : "",
      addedAt: typeof o.addedAt === "number" && isFinite(o.addedAt) ? o.addedAt : Date.now(),
      voice: typeof o.voice === "string" ? o.voice.slice(0, 2000) : "",
      voiceEdited: o.voiceEdited === true,
      passages,
    });
  }
  return out;
}

export async function exportBooks(): Promise<BackupBook[]> {
  try {
    const metas = await listBooks();
    if (!metas.length) return [];
    return packBooks(metas, await allPassages());
  } catch {
    return []; // нет доступа к хранилищу книг: остальная копия не должна из-за этого ломаться
  }
}

// Возвращает, сколько книг добавлено. Уже загруженные (то же название и автор) не дублируются.
export async function restoreBooks(raw: unknown): Promise<number> {
  const books = cleanBackupBooks(raw);
  if (!books.length) return 0;
  const have = new Set((await listBooks()).map((b) => `${b.title}\u0000${b.author}`));
  let added = 0;
  for (const b of books) {
    const key = `${b.title}\u0000${b.author}`;
    if (have.has(key)) continue;
    have.add(key);
    const id = newId();
    const passages: Passage[] = b.passages.map((p, idx) => ({ id: `${id}:${idx}`, bookId: id, bookTitle: b.title, author: b.author, chapter: p.chapter, idx, text: p.text }));
    await saveBook(
      {
        id,
        title: b.title,
        author: b.author,
        addedAt: b.addedAt,
        chapters: new Set(passages.map((p) => p.chapter)).size,
        passages: passages.length,
        chars: passages.reduce((a, p) => a + p.text.length, 0),
        voice: b.voice,
        voiceEdited: b.voiceEdited,
      },
      passages
    );
    added++;
  }
  return added;
}
