import { supportResourcesForTimezone } from "../distressDetection.js";

// Чистые функции Наставника без обращений к базе и ИИ: их проверяют обычные тесты.

export interface MentorMessage {
  role: "user" | "assistant";
  content: string;
}

export interface MentorSource {
  id: string; // З1
  date: string; // 18 дек
  text: string;
}

export interface MentorBookSource {
  id: string; // К1
  book: string;
  author: string;
  chapter: string;
  text: string; // найденное место целиком (идёт в запрос к ИИ)
  excerpt?: string; // самая подходящая часть для показа человеку
}

export interface MentorReply {
  reply: string;
  step: string | null;
  sources: MentorSource[];
  books?: MentorBookSource[];
  crisis?: boolean;
}

// ---------- чистые функции (проверяются тестами) ----------

const RU_MONTHS = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
export function shortDate(d: Date): string {
  return `${d.getUTCDate()} ${RU_MONTHS[d.getUTCMonth()]}`;
}

// Слова для сравнения: без регистра и ё, длиннее трёх букв, окончание отрезано грубо (по первым 5 буквам).
export function keywords(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().replace(/ё/g, "е").split(/[^a-zа-я0-9]+/)) {
    if (w.length >= 4) out.add(w.slice(0, 5));
  }
  return out;
}

export interface EntryLite {
  id: string;
  createdAt: Date;
  content: string;
}

// Старые записи, которые по словам ближе всего к тому, о чём человек пишет сейчас.
export function pickRelevantEntries(entries: EntryLite[], query: string, n: number): EntryLite[] {
  const q = keywords(query);
  if (!q.size || n <= 0) return [];
  const scored = entries
    .map((e) => {
      let hit = 0;
      for (const w of keywords(e.content)) if (q.has(w)) hit++;
      return { e, hit };
    })
    .filter((x) => x.hit >= 2)
    .sort((a, b) => b.hit - a.hit || b.e.createdAt.getTime() - a.e.createdAt.getTime());
  return scored.slice(0, n).map((x) => x.e);
}

// Разбор ответа модели: метки записей (З1) и мест из книг (К1) превращаются в карточки источников,
// строка «ШАГ:» выделяется. Метка, которой не было в контексте, из текста просто убирается.
export function parseMentorOutput(
  raw: string,
  sources: MentorSource[],
  books: MentorBookSource[] = []
): { reply: string; step: string | null; sources: MentorSource[]; books: MentorBookSource[] } {
  let text = raw.replace(/```[a-z]*|```/g, "").trim();
  let step: string | null = null;
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^\s*(?:\*\*)?ШАГ(?:\*\*)?\s*[:：]\s*(.+)$/i.exec(lines[i]!);
    if (m) {
      step = m[1]!.replace(/\*+/g, "").trim().slice(0, 300) || null;
      lines.splice(i, 1);
      break;
    }
  }
  text = lines.join("\n").trim();
  const known = new Map(sources.map((x) => [x.id, x]));
  const knownBooks = new Map(books.map((x) => [x.id, x]));
  const used: MentorSource[] = [];
  const usedBooks: MentorBookSource[] = [];
  text = text.replace(/\s*\[?\s*([ЗК]\d{1,2})\s*\]?/g, (whole, id: string) => {
    const s = known.get(id);
    const k = knownBooks.get(id);
    if (!s && !k) return whole.includes("[") ? "" : whole;
    if (s && !used.includes(s)) used.push(s);
    if (k && !usedBooks.includes(k)) usedBooks.push(k);
    return "";
  });
  text = text.replace(/ +([.,;:!?])/g, "$1").replace(/[ \t]{2,}/g, " ").trim();
  return { reply: text, step, sources: used, books: usedBooks };
}

export function mentorCrisisText(timezone: string): string {
  const res = supportResourcesForTimezone(timezone);
  return (
    "Я слышу тебя, и это важно. Давай остановим разбор дел: сейчас главное — ты.\n\n" +
    "Если можешь, расскажи о том, как тебе сейчас, кому-то из близких. Ты не обязан справляться один.\n\n" +
    res.map((r) => `${r.label}: ${r.contact}`).join("\n") +
    "\n\nЯ программа, а не специалист, и помочь так, как может живой человек, не могу."
  );
}

