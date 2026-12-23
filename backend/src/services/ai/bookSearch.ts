// Поиск по книгам Наставника: обычный BM25 по основам слов. Не зависит ни от базы, ни от ИИ,
// поэтому проверяется обычными тестами. Сами книги хранит телефон (IndexedDB) и подключает через setBookProvider.

export interface Passage {
  id: string;
  bookId: string;
  bookTitle: string;
  author: string;
  chapter: string; // название главы или раздела
  idx: number; // порядковый номер отрывка в книге
  text: string;
}

export interface BookVoice {
  bookId: string;
  title: string;
  author: string;
  voice: string; // как автор говорит и во что верит (составляет ИИ, человек может поправить)
}

export interface BookProvider {
  count(): Promise<number>;
  voices(): Promise<BookVoice[]>;
  search(queries: SearchQuery[], n: number): Promise<Passage[]>;
}

export interface SearchQuery {
  text: string;
  weight: number;
}

let provider: BookProvider | null = null;
export function setBookProvider(p: BookProvider | null) {
  provider = p;
}
export function getBookProvider(): BookProvider | null {
  return provider;
}

const STOP = new Set(
  (
    "этот эта это эти этого этой этом этих этому того тому такой такая такие также тоже будет будут была были было быть " +
    "чтобы который которая которые которое которых которой когда тогда потом если только очень более можно нужно надо " +
    "есть всех всего всем всей себя себе свой свои своей своих между после перед через или либо даже уже ещё еще " +
    "того почти около перед против среди вместе опять снова сейчас здесь тут там где куда откуда зачем почему " +
    "that this with from have they were been will would there their what when which your about into than then them " +
    "some more also only very just such like"
  ).split(/\s+/)
);

// Основа слова: без регистра и ё, длиннее трёх букв, окончание отрезано грубо (по первым 5 буквам).
export function stems(text: string): string[] {
  const out: string[] = [];
  for (const w of text.toLowerCase().replace(/ё/g, "е").split(/[^a-zа-я0-9]+/)) {
    if (w.length >= 4 && !STOP.has(w)) out.push(w.slice(0, 5));
  }
  return out;
}

export interface BookIndex {
  passages: Passage[];
  tf: Array<Map<string, number>>;
  len: number[];
  df: Map<string, number>;
  avg: number;
}

export function buildIndex(passages: Passage[]): BookIndex {
  const tf: Array<Map<string, number>> = [];
  const len: number[] = [];
  const df = new Map<string, number>();
  for (const p of passages) {
    const m = new Map<string, number>();
    const toks = stems(p.text);
    // слова из названия главы тоже считаются, но один раз
    for (const t of new Set(stems(p.chapter))) m.set(t, 1);
    for (const t of toks) m.set(t, (m.get(t) ?? 0) + 1);
    tf.push(m);
    len.push(toks.length || 1);
    for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const avg = len.length ? len.reduce((a, b) => a + b, 0) / len.length : 1;
  return { passages, tf, len, df, avg };
}

const K1 = 1.5;
const B = 0.75;

function scoreQuery(ix: BookIndex, q: string): { score: number[]; matched: number[]; terms: number } {
  const terms = [...new Set(stems(q))];
  const N = ix.passages.length;
  const score = new Array<number>(N).fill(0);
  const matched = new Array<number>(N).fill(0);
  for (const t of terms) {
    const df = ix.df.get(t);
    if (!df) continue;
    const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
    for (let i = 0; i < N; i++) {
      const f = ix.tf[i]!.get(t);
      if (!f) continue;
      score[i]! += (idf * (f * (K1 + 1))) / (f + K1 * (1 - B + (B * ix.len[i]!) / ix.avg));
      matched[i]!++;
    }
  }
  return { score, matched, terms: terms.length };
}

// Кандидаты по словам: индексы отрывков от лучшего к худшему. Оценка каждого запроса приводится к шкале 0..1,
// чтобы длинный запрос не заглушал короткий; слабые совпадения (меньше 40% от лучшего) отбрасываются.
export function bm25Candidates(ix: BookIndex, queries: SearchQuery[]): number[] {
  const N = ix.passages.length;
  if (!N) return [];
  const total = new Array<number>(N).fill(0);
  const hit = new Array<number>(N).fill(0);
  for (const q of queries) {
    const r = scoreQuery(ix, q.text);
    if (!r.terms) continue;
    const need = r.terms >= 3 ? 2 : 1; // при длинном запросе одно случайное слово — не совпадение
    let max = 0;
    for (let i = 0; i < N; i++) if (r.matched[i]! >= need && r.score[i]! > max) max = r.score[i]!;
    if (!max) continue;
    for (let i = 0; i < N; i++) {
      if (r.matched[i]! < need) continue;
      total[i]! += (q.weight * r.score[i]!) / max;
      hit[i]!++;
    }
  }
  const order = [...Array(N).keys()].filter((i) => total[i]! > 0).sort((a, b) => total[b]! - total[a]! || hit[b]! - hit[a]!);
  if (!order.length) return [];
  const top = total[order[0]!]!;
  return order.filter((i) => total[i]! >= top * 0.4);
}

// Из одной главы берём не больше двух отрывков: иначе весь ответ будет из одного места.
function limitPerChapter(list: Passage[], n: number): Passage[] {
  const out: Passage[] = [];
  const perChapter = new Map<string, number>();
  for (const p of list) {
    const key = `${p.bookId}|${p.chapter}`;
    if ((perChapter.get(key) ?? 0) >= 2) continue;
    perChapter.set(key, (perChapter.get(key) ?? 0) + 1);
    out.push(p);
    if (out.length >= n) break;
  }
  return out;
}

// Только по словам: так работает поиск, пока у книги нет смысловых векторов.
export function searchIndex(ix: BookIndex, queries: SearchQuery[], n: number): Passage[] {
  if (n <= 0) return [];
  return limitPerChapter(bm25Candidates(ix, queries).map((i) => ix.passages[i]!), n);
}

// ---------- поиск по смыслу ----------

export function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i]! * b[i]!;
  return s;
}

export interface SemanticHit {
  id: string;
  cos: number;
}

// Для каждого отрывка берётся лучшее сходство с любым из запросов (запросы тоже с весами: исходные слова весят больше).
export function cosineRank(vectors: Map<string, Float32Array>, queryVecs: Array<{ v: Float32Array; weight: number }>, k = 30): SemanticHit[] {
  const out: SemanticHit[] = [];
  for (const [id, v] of vectors) {
    let best = -1;
    for (const q of queryVecs) {
      const c = dot(v, q.v) * (q.weight >= 1 ? 1 : 0.5 + q.weight / 2); // запрос с меньшим весом чуть приглушается
      if (c > best) best = c;
    }
    out.push({ id, cos: best });
  }
  return out.sort((a, b) => b.cos - a.cos).slice(0, k);
}

// Порог «похоже по смыслу»: не ниже SEM_MIN и не дальше SEM_GAP от лучшего. Без него смысловой поиск всегда
// выдаёт хоть что-то, даже когда в книгах ничего нет. Цифры подобраны под gemini-embedding-001.
export const SEM_MIN = 0.5;
export const SEM_GAP = 0.08;

// Слияние двух списков (по словам и по смыслу) методом взаимных рангов: место, которое нашли оба способа, выше всех.
export function fuse(ix: BookIndex, wordIdx: number[], sem: SemanticHit[], n: number): Passage[] {
  const byId = new Map(ix.passages.map((p, i) => [p.id, i]));
  const top = sem[0]?.cos ?? 0;
  const semOk = sem.filter((h) => h.cos >= SEM_MIN && h.cos >= top - SEM_GAP && byId.has(h.id));
  const score = new Map<number, number>();
  const K = 60;
  wordIdx.slice(0, 20).forEach((i, r) => score.set(i, (score.get(i) ?? 0) + 1 / (K + r)));
  semOk.slice(0, 20).forEach((h, r) => {
    const i = byId.get(h.id)!;
    score.set(i, (score.get(i) ?? 0) + 1 / (K + r));
  });
  const order = [...score.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([i]) => ix.passages[i]!);
  return limitPerChapter(order, n);
}

// Самое подходящее место отрывка для показа человеку: предложение, где больше всего слов запроса, и соседнее, если оно короткое.
export function bestExcerpt(text: string, queryTexts: string[], max = 240): string {
  const want = new Set(queryTexts.flatMap((q) => stems(q)));
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const sentences = flat.split(/(?<=[.!?…»”"])\s+/);
  let best = 0;
  let bestScore = -1;
  sentences.forEach((snt, i) => {
    let sc = 0;
    for (const t of new Set(stems(snt))) if (want.has(t)) sc++;
    if (sc > bestScore) {
      bestScore = sc;
      best = i;
    }
  });
  let out = sentences[best]!;
  for (let j = best + 1; j < sentences.length && out.length + sentences[j]!.length < max; j++) out += ` ${sentences[j]}`;
  if (out.length > max) out = out.slice(0, max).replace(/\s+\S*$/, "") + "…";
  return out;
}
