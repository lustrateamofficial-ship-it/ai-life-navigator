// Наставник: разговор хранится только на телефоне, число вопросов в день ограничено, приветствие
// собирается из данных без обращения к ИИ. Файл без зависимостей от интерфейса: его проверяют тесты.
import { dayKey } from "./dayKey";

export const MENTOR_DAILY_LIMIT = 30;
const CHAT = "navigator:mentor-chat";
const USAGE = "navigator:mentor-usage";
const KEEP = 40;
const THEME = "navigator:mentor-theme";

export type MentorTheme = "dark" | "light";

// Тема вкладки «Наставник» своя: тёмный зал нравится не всем, днём удобнее светлая.
export function readMentorTheme(): MentorTheme {
  try {
    return localStorage.getItem(THEME) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}
export function writeMentorTheme(t: MentorTheme) {
  try {
    localStorage.setItem(THEME, t);
  } catch {
    /* не сохранилась: останется до перезапуска */
  }
}

export interface MentorSourceCard {
  id: string;
  date: string;
  text: string;
}

export interface MentorBookCard {
  id: string;
  book: string;
  author: string;
  chapter: string;
  text: string;
}

export interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  at: number;
  step?: string | null;
  stepAdded?: boolean;
  sources?: MentorSourceCard[];
  books?: MentorBookCard[];
  crisis?: boolean;
}

function readJson(key: string): any {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function readChat(): ChatMsg[] {
  const raw = readJson(CHAT);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content)
    .map((m: any) => ({
      id: typeof m.id === "string" ? m.id : String(m.at ?? Math.random()),
      role: m.role,
      content: m.content,
      at: typeof m.at === "number" ? m.at : 0,
      step: typeof m.step === "string" ? m.step : null,
      stepAdded: m.stepAdded === true,
      sources: Array.isArray(m.sources) ? m.sources.filter((s: any) => s && typeof s.text === "string").map((s: any) => ({ id: String(s.id ?? ""), date: String(s.date ?? ""), text: s.text })) : [],
      books: Array.isArray(m.books) ? m.books.filter((b: any) => b && typeof b.text === "string").map((b: any) => ({ id: String(b.id ?? ""), book: String(b.book ?? ""), author: String(b.author ?? ""), chapter: String(b.chapter ?? ""), text: b.text })) : [],
      crisis: m.crisis === true,
    }))
    .slice(-KEEP);
}

export function writeChat(list: ChatMsg[]) {
  try {
    localStorage.setItem(CHAT, JSON.stringify(list.slice(-KEEP)));
  } catch {
    /* память переполнена: разговор не сохранится, но работать продолжит */
  }
}

export function clearChat() {
  try {
    localStorage.removeItem(CHAT);
  } catch {
    /* нечего чистить */
  }
}

// ---------- лимит вопросов ----------
export function usedToday(now = new Date()): number {
  const u = readJson(USAGE);
  return u && u.day === dayKey(now) && typeof u.count === "number" ? u.count : 0;
}

export function questionsLeft(now = new Date()): number {
  return Math.max(0, MENTOR_DAILY_LIMIT - usedToday(now));
}

export function noteQuestion(now = new Date()) {
  try {
    localStorage.setItem(USAGE, JSON.stringify({ day: dayKey(now), count: usedToday(now) + 1 }));
  } catch {
    /* счётчик не запомнился: лимит просто не сработает */
  }
}

// ---------- приветствие ----------
export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

// Сколько дней подряд привычка не отмечена. Даты записей «ГГГГ-ММ-ДД», запись за сегодня считается отметкой.
export function habitGapDays(doneKeys: string[], today: string, startedKey?: string | null): number {
  const toDay = (k: string) => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
  const last = [...doneKeys].sort().pop() ?? startedKey ?? null;
  if (!last) return 0;
  return Math.max(0, Math.round((toDay(today) - toDay(last)) / 86400000));
}

export interface GreetingInput {
  now: Date;
  doneToday: number;
  open: number;
  overdue: number;
  missedHabits: Array<{ title: string; days: number }>;
}

const WEEKDAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];

export function greetingText(g: GreetingInput): string {
  const hh = String(g.now.getHours()).padStart(2, "0");
  const mm = String(g.now.getMinutes()).padStart(2, "0");
  const parts: string[] = [`Сегодня ${WEEKDAYS[g.now.getDay()]}, ${hh}:${mm}.`];
  if (g.doneToday > 0) parts.push(`${g.doneToday} ${plural(g.doneToday, ["задача закрыта", "задачи закрыты", "задач закрыто"])}.`);
  else if (g.open > 0) parts.push(`Закрытых задач сегодня пока нет, открытых ${g.open}.`);
  if (g.overdue > 0) parts.push(`Просрочено: ${g.overdue}.`);
  const h = g.missedHabits[0];
  if (h) parts.push(`«${h.title}» ты пропускаешь уже ${h.days} ${plural(h.days, ["день", "дня", "дней"])}.`);
  if (parts.length === 1 && g.open === 0) return "Садись. Я пока мало знаю о тебе. Расскажи, чем живёшь и к чему идёшь, а записи, задачи и привычки помогут мне узнавать тебя лучше.";
  parts.push("Расскажи, что на самом деле происходит?");
  return parts.join(" ");
}

export const STARTERS: Array<{ label: string; text: string; main?: boolean }> = [
  { label: "Разобрать мой день", text: "Разбери мой день и скажи честно, что ты видишь.", main: true },
  { label: "Не могу собраться", text: "Не могу собраться и начать. Что со мной не так и с чего начать?" },
  { label: "Сомневаюсь в решении", text: "Я сомневаюсь в одном решении. Помоги в нём разобраться." },
  { label: "Просто поговорить", text: "Хочу просто поговорить." },
];

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
