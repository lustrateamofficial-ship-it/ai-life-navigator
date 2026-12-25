// Раскладка задач по спискам «Сегодня», «Скоро», «Когда-нибудь» и «Журнал». Чистые функции.
import { addDaysKey } from "./taskParse";

export interface TaskLike {
  id: string;
  title: string;
  status: string;
  priority?: string;
  deadline?: string | null;
  scheduledTime?: string | null;
  completedAt?: string | null;
  remindAt?: string | null;
}

// Срок хранится как полдень выбранного дня по UTC: так задача попадает в нужный день при любом часовом поясе.
export const dateKey = (iso?: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : "");
export const deadlineOf = (key: string) => (key ? `${key}T12:00:00.000Z` : null);

export interface Groups<T extends TaskLike> {
  overdue: T[];
  today: T[];
  undated: T[]; // старые задачи без срока: остаются в «Сегодня», пока их не разложат
  soon: Array<{ key: string; tasks: T[] }>; // ближайшие 7 дней, только непустые
  later: T[];
  someday: T[];
  doneToday: T[];
  done: T[]; // весь журнал, новые сверху
}

const byTime = <T extends TaskLike>(a: T, b: T) => {
  const ta = a.remindAt ? new Date(a.remindAt).getTime() : Infinity;
  const tb = b.remindAt ? new Date(b.remindAt).getTime() : Infinity;
  return ta - tb;
};

export function groupTasks<T extends TaskLike>(tasks: T[], todayKey: string): Groups<T> {
  const g: Groups<T> = { overdue: [], today: [], undated: [], soon: [], later: [], someday: [], doneToday: [], done: [] };
  const soonMap = new Map<string, T[]>();
  const weekEnd = addDaysKey(todayKey, 7);
  for (const t of tasks) {
    if (t.status === "done") {
      g.done.push(t);
      if (t.completedAt && localKey(t.completedAt) === todayKey) g.doneToday.push(t);
      continue;
    }
    if (t.status === "cancelled") continue;
    const day = dateKey(t.deadline) || dateKey(t.scheduledTime);
    if (t.status === "postponed" && !day) {
      g.someday.push(t);
      continue;
    }
    if (!day) g.undated.push(t);
    else if (day < todayKey) g.overdue.push(t);
    else if (day === todayKey) g.today.push(t);
    else if (day <= weekEnd) soonMap.set(day, [...(soonMap.get(day) ?? []), t]);
    else g.later.push(t);
  }
  g.overdue.sort((a, b) => (dateKey(a.deadline) < dateKey(b.deadline) ? -1 : 1));
  g.today.sort(byTime);
  g.soon = [...soonMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([key, list]) => ({ key, tasks: list.sort(byTime) }));
  g.later.sort((a, b) => (dateKey(a.deadline) < dateKey(b.deadline) ? -1 : 1));
  g.done.sort((a, b) => new Date(b.completedAt ?? 0).getTime() - new Date(a.completedAt ?? 0).getTime());
  return g;
}

// Местный день по моменту времени (completedAt хранится в UTC).
function localKey(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const REPEAT_LABEL: Record<string, string> = { daily: "каждый день", weekdays: "по будням", weekends: "по выходным", weekly: "каждую неделю", monthly: "каждый месяц" };

const DOW = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const MONTH_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const DOW_FULL = ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];
const MONTH_FULL = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

function parts(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return { y: y!, m: m! - 1, d: d!, wd: new Date(y!, m! - 1, d!).getDay() };
}

// Короткая подпись дня: «Сегодня», «Завтра», «пт, 25 дек».
export function dayLabel(key: string, todayKey: string): string {
  if (key === todayKey) return "Сегодня";
  if (key === addDaysKey(todayKey, 1)) return "Завтра";
  const p = parts(key);
  return `${DOW[p.wd]}, ${p.d} ${MONTH_SHORT[p.m]}`;
}

// Заголовок раздела в «Скоро»: «Завтра, пятница», «Воскресенье, 27 декабря».
export function dayHeading(key: string, todayKey: string): string {
  const p = parts(key);
  if (key === addDaysKey(todayKey, 1)) return `Завтра, ${DOW_FULL[p.wd]!.toLowerCase()}`;
  return `${DOW_FULL[p.wd]}, ${p.d} ${MONTH_FULL[p.m]}`;
}

export interface When {
  date: string | null;
  time: string | null;
  repeat: string | null;
  someday: boolean;
}

export function whenLabel(w: When, todayKey: string): string {
  if (w.someday) return "Когда-нибудь";
  const out = [w.date ? dayLabel(w.date, todayKey) : "Без срока"];
  if (w.time) out.push(w.time);
  if (w.repeat) out.push(REPEAT_LABEL[w.repeat] ?? w.repeat);
  return out.join(" · ");
}
