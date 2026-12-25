// Расписание недели: чистая логика без базы и ИИ (разбор ответа модели, проверка дня правилами).
// Лежит в backend, потому что её же использует телефон: так проверки одинаковы и в приложении, и в тестах.

export interface SchedItem {
  time: string; // "ЧЧ:ММ", начало
  end: string | null; // "ЧЧ:ММ" или null
  title: string;
  remind: boolean; // напоминать ли об этом пункте
}

export interface DayNote {
  level: "warn" | "info";
  text: string;
}

export const DAY_NAMES = ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];
export const MAX_ITEMS_PER_DAY = 40;

// Принимает «7:30», «07.30», «7-30» и отдаёт «07:30»; всё остальное — null.
export function normTime(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^(\d{1,2})[:.\-](\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
}

export const toMin = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const fromMin = (m: number): string => {
  const x = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};

// Приводит что угодно (ответ модели, файл копии) к аккуратному списку: время по порядку, без дублей и мусора.
export function normalizeItems(raw: unknown, max = MAX_ITEMS_PER_DAY): SchedItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SchedItem[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const time = normTime(o.time);
    const title = typeof o.title === "string" ? o.title.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    if (!time || !title) continue;
    let end = normTime(o.end);
    if (end && toMin(end) <= toMin(time)) end = null;
    const key = `${time}|${title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ time, end, title, remind: o.remind === false ? false : true });
  }
  out.sort((a, b) => toMin(a.time) - toMin(b.time) || a.title.localeCompare(b.title, "ru"));
  return out.slice(0, max);
}

const WAKE = /подъ[её]м|встаю|просыпа|пробужд|вставать/i;
const BED = /\bсон\b|спать|спат[ьк]|ложусь|отбой|засып/i;
const MEAL = /завтрак|обед|ужин|перекус|поесть|покушать|еда\b|приём пищи|прием пищи/i;

const dur = (m: number) => `${Math.floor(m / 60)} ч${m % 60 ? ` ${m % 60} мин` : ""}`;

// Проверка дня по правилам: пересечения, сколько сна, нет ли многочасовых промежутков без еды.
// nextDay нужен, чтобы посчитать сон через полночь: ложусь сегодня, встаю завтра.
export function checkDay(items: SchedItem[], nextDay: SchedItem[] = []): DayNote[] {
  const notes: DayNote[] = [];
  const list = normalizeItems(items);
  if (!list.length) return [{ level: "info", text: "День пока пустой." }];

  // Дело-точка внутри длинного (обед посреди работы) — нормально. Пересечением считаем два отрезка, наползающих друг на друга.
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    if (!a.end) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]!;
      if (b.end && toMin(b.time) < toMin(a.end)) notes.push({ level: "warn", text: `«${a.title}» идёт до ${a.end}, а «${b.title}» уже в ${b.time}: пересекаются.` });
    }
  }

  const wake = list.find((x) => WAKE.test(x.title) && toMin(x.time) <= 12 * 60);
  const bed = [...list].reverse().find((x) => BED.test(x.title) && toMin(x.time) >= 18 * 60);
  if (bed) {
    const nextWake = nextDay.find((x) => WAKE.test(x.title) && toMin(x.time) <= 12 * 60) ?? wake;
    if (nextWake) {
      const sleep = 24 * 60 - toMin(bed.time) + toMin(nextWake.time);
      if (sleep < 7 * 60) notes.push({ level: "warn", text: `Сна получается ${dur(sleep)}: ложишься в ${bed.time}, встаёшь в ${nextWake.time}. Меньше 7 часов.` });
      else if (sleep > 10 * 60) notes.push({ level: "info", text: `Сна ${dur(sleep)}: это больше обычной нормы.` });
    }
  } else if (list.length >= 3) {
    notes.push({ level: "info", text: "В дне нет отбоя. Добавь, во сколько ложишься спать: так видно, хватает ли сна." });
  }

  const meals = list.filter((x) => MEAL.test(x.title));
  if (!meals.length && list.length >= 3) notes.push({ level: "info", text: "В дне нет приёмов пищи." });
  for (let i = 0; i < meals.length - 1; i++) {
    const gap = toMin(meals[i + 1]!.time) - toMin(meals[i]!.time);
    if (gap > 6 * 60) notes.push({ level: "warn", text: `Между «${meals[i]!.title}» (${meals[i]!.time}) и «${meals[i + 1]!.title}» (${meals[i + 1]!.time}) ${dur(gap)} без еды.` });
  }
  if (wake && meals[0] && toMin(meals[0].time) - toMin(wake.time) > 3 * 60) notes.push({ level: "info", text: `Первый приём пищи в ${meals[0].time}, через ${dur(toMin(meals[0].time) - toMin(wake.time))} после подъёма.` });
  return notes;
}

export interface AiDay {
  items: SchedItem[];
  notes: string[];
  suggest: SchedItem[];
}

// Ответ модели: достаём JSON даже из обрамления ```, остальное проверяем сами.
export function parseAiDay(raw: string): AiDay {
  const cleaned = raw.replace(/```json|```/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  let obj: any = {};
  if (start >= 0 && end > start) {
    try {
      obj = JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      obj = {};
    }
  }
  const notes = Array.isArray(obj.notes) ? obj.notes.filter((n: unknown): n is string => typeof n === "string" && n.trim().length > 0).map((n: string) => n.trim().slice(0, 300)).slice(0, 5) : [];
  return { items: normalizeItems(obj.items), notes, suggest: normalizeItems(obj.suggest, 6) };
}
