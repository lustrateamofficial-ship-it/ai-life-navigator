// Связывает хранилище книг на телефоне с Наставником: он спрашивает, а здесь ищут по книгам.
// Поиск гибридный: по словам (BM25) и по смыслу (векторы Gemini), результаты сливаются. Если векторов нет
// (нет ключа Gemini, индекс ещё строится, сеть недоступна), работает только поиск по словам.
import { bm25Candidates, buildIndex, cosineRank, fuse, searchIndex, setBookProvider, type BookIndex } from "../../backend/src/services/ai/bookSearch";
import { embedTexts, isEmbeddingConfigured } from "../../backend/src/services/ai/bookEmbeddings";
import { allPassages, allVectors, booksVersion, listBooks, toVoice, vectorsVersion } from "./bookStore";

let cache: { v: number; ix: BookIndex } | null = null;
let vcache: { v: number; vecs: Map<string, Float32Array> } | null = null;

async function index(): Promise<BookIndex> {
  const v = booksVersion();
  if (!cache || cache.v !== v) cache = { v, ix: buildIndex(await allPassages()) };
  return cache.ix;
}

async function vectors(): Promise<Map<string, Float32Array>> {
  const v = vectorsVersion() * 1000 + booksVersion();
  if (!vcache || vcache.v !== v) vcache = { v, vecs: await allVectors() };
  return vcache.vecs;
}

export function registerBookProvider() {
  setBookProvider({
    async count() {
      try {
        return (await listBooks()).length;
      } catch {
        return 0; // нет IndexedDB (например, приватный режим): работаем без книг
      }
    },
    async voices() {
      try {
        return (await listBooks()).filter((b) => b.voice).map(toVoice);
      } catch {
        return [];
      }
    },
    async search(queries, n) {
      try {
        const ix = await index();
        if (!isEmbeddingConfigured()) return searchIndex(ix, queries, n);
        const vecs = await vectors();
        if (!vecs.size) return searchIndex(ix, queries, n);
        let sem: ReturnType<typeof cosineRank> = [];
        try {
          const qv = await embedTexts(queries.map((q) => q.text.slice(0, 1500)), "query");
          sem = cosineRank(vecs, qv.map((v, i) => ({ v, weight: queries[i]!.weight })));
        } catch {
          /* вектор запроса не получился (сеть, лимит): остаёмся на словах */
        }
        return fuse(ix, bm25Candidates(ix, queries), sem, n);
      } catch {
        return [];
      }
    },
  });
}
