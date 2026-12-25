// Смысловой индекс книг: каждый отрывок превращается в вектор (Gemini), по ним потом ищется «по смыслу».
// Бесплатный ключ ограничен (около 30 тысяч токенов в минуту и ~1000 отрывков в день), поэтому индекс строится
// в фоне, не торопясь, и продолжается с того места, где остановился. Пока он не готов, поиск идёт по словам.
import { embedTexts, EmbedError, isEmbeddingConfigured } from "../../backend/src/services/ai/bookEmbeddings";
import { allPassages, listBooks, onBooksChanged, putVectors, vectorIds } from "./bookStore";

const PAUSE_KEY = "navigator:books-index-pause";
const BATCH = 16;
const TOKENS_PER_MIN = 24000; // с запасом от лимита 30000
const SLICE = 1800;

export interface IndexState {
  running: boolean;
  done: number;
  total: number;
  pausedUntil: number; // 0 — не на паузе
  reason: string; // почему пауза или что случилось
}

let state: IndexState = { running: false, done: 0, total: 0, pausedUntil: readPause(), reason: "" };
const subs = new Set<() => void>();
let loop: Promise<void> | null = null;

function readPause(): number {
  try {
    return Number(localStorage.getItem(PAUSE_KEY)) || 0;
  } catch {
    return 0;
  }
}
function writePause(t: number) {
  try {
    if (t) localStorage.setItem(PAUSE_KEY, String(t));
    else localStorage.removeItem(PAUSE_KEY);
  } catch {
    /* пауза не запомнится: после перезапуска просто попробуем снова */
  }
}
function set(patch: Partial<IndexState>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}

export function indexState(): IndexState {
  return state;
}
export function onIndexState(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}
export const semanticAvailable = isEmbeddingConfigured;

export function embedText(p: { bookTitle: string; chapter: string; text: string }): string {
  // название книги и главы в начале даёт векторам нужный контекст
  return `${p.bookTitle}. ${p.chapter}\n${p.text}`.slice(0, SLICE);
}

function tomorrow(): number {
  const d = new Date();
  d.setHours(24, 5, 0, 0);
  return d.getTime();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// force — человек нажал «Продолжить»: пауза снимается.
export function startIndexing(force = false): Promise<void> {
  if (!isEmbeddingConfigured()) return Promise.resolve();
  if (force) {
    writePause(0);
    set({ pausedUntil: 0, reason: "" });
  }
  if (!loop) loop = run().finally(() => (loop = null));
  return loop;
}

async function run(): Promise<void> {
  if (state.pausedUntil > Date.now()) return;
  set({ running: true, reason: "" });
  try {
    const have = await vectorIds();
    const todo = (await allPassages()).filter((p) => !have.has(p.id));
    set({ done: 0, total: todo.length });
    const window: Array<{ t: number; tokens: number }> = []; // что отправили за последнюю минуту
    let rateErrors = 0;
    for (let i = 0; i < todo.length; ) {
      const batch = todo.slice(i, i + BATCH);
      const texts = batch.map(embedText);
      const tokens = texts.reduce((a, t) => a + Math.ceil(t.length / 2.5), 0);
      // не превышаем минутный лимит токенов: ждём, пока старые отправки «выйдут» из окна
      for (;;) {
        const now = Date.now();
        while (window.length && now - window[0]!.t > 60000) window.shift();
        const used = window.reduce((a, w) => a + w.tokens, 0);
        if (used + tokens <= TOKENS_PER_MIN || !window.length) break;
        await sleep(Math.min(5000, 60000 - (now - window[0]!.t) + 50));
      }
      try {
        window.push({ t: Date.now(), tokens });
        const vecs = await embedTexts(texts, "doc");
        await putVectors(batch.map((p, k) => ({ id: p.id, bookId: p.bookId, v: vecs[k]! })));
        i += batch.length;
        rateErrors = 0;
        set({ done: i });
      } catch (e) {
        if (e instanceof EmbedError && e.status === 429) {
          if (e.daily) {
            const until = tomorrow();
            writePause(until);
            set({ pausedUntil: until, reason: "Дневной лимит ключа Gemini исчерпан, продолжу завтра." });
            return;
          }
          if (++rateErrors >= 3) {
            const until = Date.now() + 30 * 60000;
            writePause(until);
            set({ pausedUntil: until, reason: "Ключ Gemini просит подождать, продолжу через полчаса." });
            return;
          }
          await sleep(65000);
          continue;
        }
        if (e instanceof EmbedError && (e.status === 400 || e.status === 401 || e.status === 403)) {
          set({ reason: "Ключ Gemini не подошёл для поиска по смыслу. Проверь его в Настройках." });
          return;
        }
        // сеть пропала или сервер ответил ошибкой: пробуем позже, а прогресс уже сохранён
        const until = Date.now() + 10 * 60000;
        writePause(until);
        set({ pausedUntil: until, reason: "Нет связи с Gemini, попробую позже." });
        return;
      }
    }
  } finally {
    set({ running: false });
  }
}

// Книги добавили или убрали: индекс надо достроить. Вызывается один раз при запуске приложения.
export function watchBooks() {
  // просим систему не вычищать данные приложения при нехватке места: книги и их разбор стоили ИИ-запросов
  try {
    void navigator.storage?.persist?.();
  } catch {
    /* не поддерживается: остаётся обычное хранение */
  }
  onBooksChanged(() => {
    void startIndexing();
  });
  window.setTimeout(() => void listBooks().then((b) => {
        if (b.length) void startIndexing();
      }).catch(() => undefined), 4000);
}
