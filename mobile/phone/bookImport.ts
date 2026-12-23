// Загрузка книги: файл → разбор → отрывки в хранилище → портрет автора (если есть ИИ).
import { api } from "../src/api/client";
import { isAnyAiConfigured } from "../shim/env";
import { BookError, parseEpub, toPassages, voiceSample } from "./epubRead";
import { listBooks, passagesOf, saveBook, setVoice, type BookMeta } from "./bookStore";
import { newId } from "./mentor";

export type ImportStep = "read" | "parse" | "save" | "voice";

export async function importBook(file: File, onStep: (s: ImportStep) => void = () => {}): Promise<{ meta: BookMeta; voiceMade: boolean }> {
  onStep("read");
  const buf = await file.arrayBuffer();
  onStep("parse");
  const book = await parseEpub(buf);
  const id = newId();
  const passages = toPassages(book, id);
  if (passages.length < 3) throw new BookError("empty", "В книге слишком мало текста, чтобы с ней работать.");
  const dup = (await listBooks()).find((b) => b.title === book.title && b.author === book.author);
  if (dup) throw new BookError("empty", `Книга «${book.title}» уже загружена.`);
  onStep("save");
  const meta: BookMeta = {
    id,
    title: book.title,
    author: book.author,
    addedAt: Date.now(),
    chapters: new Set(passages.map((p) => p.chapter)).size,
    passages: passages.length,
    chars: passages.reduce((a, p) => a + p.text.length, 0),
    voice: "",
    voiceEdited: false,
  };
  await saveBook(meta, passages);
  onStep("voice");
  const voiceMade = await makeVoice(meta.id).catch(() => false);
  return { meta, voiceMade };
}

// Портрет автора. Нужен ИИ; без него книга всё равно работает (поиск по словам), портрет можно составить позже.
export async function makeVoice(bookId: string): Promise<boolean> {
  if (!isAnyAiConfigured()) return false;
  const meta = (await listBooks()).find((b) => b.id === bookId);
  if (!meta || meta.voiceEdited) return false;
  const sample = voiceSample(await passagesOf(bookId));
  if (sample.length < 200) return false;
  const r = await api.post<{ voice: string }>("/ai/book-voice", { title: meta.title, author: meta.author, sample });
  if (!r.voice) return false;
  await setVoice(bookId, r.voice, false);
  return true;
}

export function importErrorText(e: unknown): string {
  if (e instanceof BookError) return e.message;
  return "Не получилось прочитать книгу. Проверь, что это файл EPUB.";
}
