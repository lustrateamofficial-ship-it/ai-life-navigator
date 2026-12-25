// Книги Наставника хранятся только на телефоне, в отдельной базе IndexedDB (не в общей базе приложения):
// книги большие, и в резервную копию дневника они не попадают.
import type { BookVoice, Passage } from "../../backend/src/services/ai/bookSearch";

export interface BookMeta {
  id: string;
  title: string;
  author: string;
  addedAt: number;
  chapters: number;
  passages: number;
  chars: number;
  voice: string; // портрет автора; пусто, пока ИИ его не составил
  voiceEdited: boolean;
}

const DB = "ego-books";
let dbp: Promise<IDBDatabase> | null = null;
const listeners = new Set<() => void>();
let version = 0;

export function booksVersion(): number {
  return version;
}
export function onBooksChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function changed() {
  version++;
  listeners.forEach((f) => f());
}

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((ok, fail) => {
      const r = indexedDB.open(DB, 2);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains("books")) d.createObjectStore("books", { keyPath: "id" });
        if (!d.objectStoreNames.contains("passages")) d.createObjectStore("passages", { keyPath: "id" }).createIndex("bookId", "bookId");
        // смысловые векторы отрывков (поиск по смыслу), версия базы 2
        if (!d.objectStoreNames.contains("vectors")) d.createObjectStore("vectors", { keyPath: "id" }).createIndex("bookId", "bookId");
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => {
        dbp = null;
        fail(r.error);
      };
    });
  }
  return dbp;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((ok, fail) => {
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
}
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((ok, fail) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => fail(tx.error);
    tx.onabort = () => fail(tx.error);
  });
}

export async function listBooks(): Promise<BookMeta[]> {
  const d = await open();
  const all = await wrap<BookMeta[]>(d.transaction("books").objectStore("books").getAll());
  return all.sort((a, b) => a.addedAt - b.addedAt);
}

// vectors: готовый смысловой разбор (из резервной копии), кладётся в той же записи: иначе индексатор успеет
// увидеть книгу без векторов и потратит ИИ на то, что уже есть.
export async function saveBook(meta: BookMeta, passages: Passage[], vectors: Array<{ id: string; bookId: string; v: Float32Array }> = []): Promise<void> {
  const d = await open();
  const tx = d.transaction(["books", "passages", "vectors"], "readwrite");
  tx.objectStore("books").put(meta);
  const ps = tx.objectStore("passages");
  for (const p of passages) ps.put(p);
  const vs = tx.objectStore("vectors");
  for (const r of vectors) vs.put(r);
  await done(tx);
  if (vectors.length) vecVersion++;
  changed();
}

export async function setVoice(id: string, voice: string, edited: boolean): Promise<void> {
  const d = await open();
  const tx = d.transaction("books", "readwrite");
  const st = tx.objectStore("books");
  const m = await wrap<BookMeta | undefined>(st.get(id));
  if (m) st.put({ ...m, voice, voiceEdited: edited });
  await done(tx);
  changed();
}

export async function deleteBook(id: string): Promise<void> {
  const d = await open();
  const tx = d.transaction(["books", "passages", "vectors"], "readwrite");
  tx.objectStore("books").delete(id);
  for (const store of ["passages", "vectors"]) {
    const keys = await wrap<IDBValidKey[]>(tx.objectStore(store).index("bookId").getAllKeys(IDBKeyRange.only(id)));
    for (const k of keys) tx.objectStore(store).delete(k);
  }
  await done(tx);
  changed();
}

export async function allPassages(): Promise<Passage[]> {
  const d = await open();
  const all = await wrap<Passage[]>(d.transaction("passages").objectStore("passages").getAll());
  return all.sort((a, b) => (a.bookId === b.bookId ? a.idx - b.idx : a.bookId < b.bookId ? -1 : 1));
}

export async function passagesOf(id: string): Promise<Passage[]> {
  const d = await open();
  const all = await wrap<Passage[]>(d.transaction("passages").objectStore("passages").index("bookId").getAll(IDBKeyRange.only(id)));
  return all.sort((a, b) => a.idx - b.idx);
}

export function toVoice(m: BookMeta): BookVoice {
  return { bookId: m.id, title: m.title, author: m.author, voice: m.voice };
}

// ---------- смысловые векторы ----------

export interface VectorRow {
  id: string; // тот же, что у отрывка
  bookId: string;
  v: Float32Array;
}

let vecVersion = 0;
export function vectorsVersion(): number {
  return vecVersion;
}

export async function putVectors(rows: VectorRow[]): Promise<void> {
  if (!rows.length) return;
  const d = await open();
  const tx = d.transaction("vectors", "readwrite");
  for (const r of rows) tx.objectStore("vectors").put(r);
  await done(tx);
  vecVersion++;
  listeners.forEach((f) => f());
}

export async function allVectors(): Promise<Map<string, Float32Array>> {
  const d = await open();
  const all = await wrap<VectorRow[]>(d.transaction("vectors").objectStore("vectors").getAll());
  return new Map(all.map((r) => [r.id, r.v]));
}

export async function vectorIds(): Promise<Set<string>> {
  const d = await open();
  const keys = await wrap<IDBValidKey[]>(d.transaction("vectors").objectStore("vectors").getAllKeys());
  return new Set(keys.map(String));
}

export async function countVectors(bookId: string): Promise<number> {
  const d = await open();
  return wrap<number>(d.transaction("vectors").objectStore("vectors").index("bookId").count(IDBKeyRange.only(bookId)));
}
