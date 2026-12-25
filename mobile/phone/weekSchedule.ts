// Расписание недели: у каждого дня недели свой список «время + дело». Хранится на телефоне,
// входит в копию данных. Напоминания строятся из него же (см. native.ts и reminderRunner.ts).
import { normalizeItems, toMin, type SchedItem } from "../../backend/src/services/ai/scheduleCore";

export type { SchedItem };
export interface WeekItem extends SchedItem {
  id: string;
}
export interface WeekSchedule {
  v: 1;
  days: Record<string, WeekItem[]>; // ключ "0".."6" по Date.getDay(): 0 — воскресенье
}

const KEY = "navigator:week-schedule";
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // порядок показа: с понедельника
export const DAY_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
export const DAY_FULL = ["воскресенье", "понедельник", "вторник", "среду", "четверг", "пятницу", "субботу"];
export const SCHEDULE_EVENT = "navigator:schedule-changed";

let seq = 0;
const newId = () => `w${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function withIds(items: SchedItem[]): WeekItem[] {
  return items.map((i) => ({ ...i, id: newId() }));
}

export function emptySchedule(): WeekSchedule {
  return { v: 1, days: {} };
}

export function normalizeSchedule(raw: any): WeekSchedule {
  const out = emptySchedule();
  if (!raw || typeof raw !== "object" || !raw.days || typeof raw.days !== "object") return out;
  for (let d = 0; d < 7; d++) {
    const list = normalizeItems(raw.days[String(d)]);
    if (list.length) {
      const ids = Array.isArray(raw.days[String(d)]) ? raw.days[String(d)] : [];
      out.days[String(d)] = list.map((i) => {
        const old = ids.find((x: any) => x && x.id && x.time === i.time && x.title === i.title);
        return { ...i, id: typeof old?.id === "string" ? old.id : newId() };
      });
    }
  }
  return out;
}

export function readSchedule(): WeekSchedule {
  try {
    return normalizeSchedule(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return emptySchedule();
  }
}

export function writeSchedule(s: WeekSchedule) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* хранилище недоступно: изменения не сохранятся */
  }
  try {
    window.dispatchEvent(new Event(SCHEDULE_EVENT));
  } catch {
    /* нет окна: нечего оповещать */
  }
}

export function dayItems(s: WeekSchedule, dow: number): WeekItem[] {
  return s.days[String(dow)] ?? [];
}

export function setDay(s: WeekSchedule, dow: number, items: SchedItem[]): WeekSchedule {
  const days = { ...s.days };
  const list = normalizeSchedule({ days: { [String(dow)]: items } }).days[String(dow)] ?? [];
  if (list.length) days[String(dow)] = list;
  else delete days[String(dow)];
  return { v: 1, days };
}

// Копирует день на другие дни; их прежнее содержимое заменяется.
export function copyDay(s: WeekSchedule, from: number, to: number[]): WeekSchedule {
  let out = s;
  const src = dayItems(s, from).map(({ time, end, title, remind }) => ({ time, end, title, remind }));
  for (const d of to) if (d !== from) out = setDay(out, d, src);
  return out;
}

export function scheduleCount(s: WeekSchedule): number {
  return Object.values(s.days).reduce((n, l) => n + l.length, 0);
}

export interface Occurrence {
  at: Date;
  title: string;
  key: string; // уникален для дня и пункта: по нему не напоминаем дважды
}

const at = (day: Date, time: string) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(toMin(time) / 60), toMin(time) % 60);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Все пункты с напоминанием на ближайшие дни, начиная с дня `from`.
export function upcoming(s: WeekSchedule, from: Date, days = 7): Occurrence[] {
  const out: Occurrence[] = [];
  for (let i = 0; i < days; i++) {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    for (const it of dayItems(s, day.getDay())) if (it.remind) out.push({ at: at(day, it.time), title: it.title, key: `${ymd(day)}|${it.id}` });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

// Пункты, чьё время пришло между `since` (не включая) и `now` (включая).
export function dueBetween(s: WeekSchedule, since: Date, now: Date): Occurrence[] {
  return upcoming(s, since, 2).filter((o) => o.at > since && o.at <= now);
}

// Строки для сводки дня: всё расписание этого дня недели.
export function linesFor(s: WeekSchedule, date: Date): { time: string; text: string }[] {
  return dayItems(s, date.getDay()).map((i) => ({ time: i.time, text: i.title }));
}
