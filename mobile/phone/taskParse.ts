// Разбор строки быстрого ввода: «Позвонить маме завтра в 18:00» → название, день, время, повтор.
// Чистая функция: «сейчас» приходит параметром, поэтому её можно проверять без часов и часовых поясов.

export type Repeat = "daily" | "weekdays" | "weekends" | "weekly" | "monthly";

export interface Parsed {
  title: string;
  date: string | null; // YYYY-MM-DD, местный день
  time: string | null; // HH:MM
  repeat: Repeat | null;
  someday: boolean;
  found: string[]; // что распознано, для подсказки под полем
}

const pad = (n: number) => String(n).padStart(2, "0");
export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function addDaysKey(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return keyOf(new Date(y!, m! - 1, d! + n));
}
const weekdayOf = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d!).getDay(); // 0 — воскресенье
};

const WEEKDAYS: Array<[RegExp, number]> = [
  [/понедельник[а-яё]*/i, 1],
  [/вторник[а-яё]*/i, 2],
  [/сред[ауы](?![а-яё])/i, 3],
  [/четверг[а-яё]*/i, 4],
  [/пятниц[а-яё]*/i, 5],
  [/суббот[а-яё]*/i, 6],
  [/воскресень[а-яё]*/i, 0],
];
const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

// Ближайший такой день недели строго после сегодняшнего: «в пятницу» в пятницу значит следующую.
export function nextWeekday(todayKey: string, wd: number): string {
  const diff = (wd - weekdayOf(todayKey) + 7) % 7 || 7;
  return addDaysKey(todayKey, diff);
}

export function nextWeekend(todayKey: string): string {
  const wd = weekdayOf(todayKey);
  if (wd === 6 || wd === 0) return todayKey;
  return addDaysKey(todayKey, 6 - wd);
}

interface Cut {
  re: RegExp;
}

export function parseTaskText(input: string, now: Date): Parsed {
  let s = ` ${input.replace(/\s+/g, " ").trim()} `;
  const today = keyOf(now);
  const found: string[] = [];
  let date: string | null = null;
  let time: string | null = null;
  let repeat: Repeat | null = null;
  let someday = false;

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void): boolean => {
    const m = s.match(re);
    if (!m) return false;
    fn(m);
    s = s.replace(re, " ");
    return true;
  };

  // повторы раньше дат: «каждую пятницу» задаёт и повтор, и ближайший день
  if (take(/\s(?:каждый\s+день|ежедневно)(?=[\s.,!?]|$)/i, () => { repeat = "daily"; found.push("каждый день"); })) {
    /* готово */
  } else if (take(/\sпо\s+будн[а-яё]+(?=[\s.,!?]|$)/i, () => { repeat = "weekdays"; found.push("по будням"); })) {
    /* готово */
  } else if (take(/\sпо\s+выходн[а-яё]+(?=[\s.,!?]|$)/i, () => { repeat = "weekends"; found.push("по выходным"); })) {
    /* готово */
  } else if (take(/\s(?:каждую\s+неделю|еженедельно)(?=[\s.,!?]|$)/i, () => { repeat = "weekly"; found.push("каждую неделю"); })) {
    /* готово */
  } else if (take(/\s(?:каждый\s+месяц|ежемесячно)(?=[\s.,!?]|$)/i, () => { repeat = "monthly"; found.push("каждый месяц"); })) {
    /* готово */
  } else {
    // «каждый понедельник», «каждую пятницу», «по понедельникам»
    for (const [re, wd] of WEEKDAYS) {
      const m = s.match(new RegExp(`\\s(?:кажд\[а-яё]+|по)\\s+${re.source}`, "i"));
      if (m) {
        repeat = "weekly";
        date = nextWeekday(today, wd);
        found.push(m[0].trim());
        s = s.replace(m[0], " ");
        break;
      }
    }
  }

  if (take(/\s(?:когда-нибудь|когда нибудь|потом|как-нибудь)(?=[\s.,!?]|$)/i, () => { someday = true; found.push("когда-нибудь"); })) {
    /* готово */
  }

  // время
  if (take(/\s(?:в|к)\s+(\d{1,2})[:.](\d{2})(?=[\s.,!?]|$)/i, (m) => {
    const h = Number(m[1]), mi = Number(m[2]);
    if (h < 24 && mi < 60) { time = `${pad(h)}:${pad(mi)}`; found.push(`в ${pad(h)}:${pad(mi)}`); }
  })) {
    /* готово */
  } else if (take(/\s(?:в|к)\s+(\d{1,2})\s*(?:час(?:ов|а)?\s*)?(утра|вечера|дня|ночи)(?=[\s.,!?]|$)/i, (m) => {
    let h = Number(m[1]);
    const part = m[2]!.toLowerCase();
    if (h > 12) return;
    if ((part === "вечера" || part === "дня") && h < 12) h += 12;
    if (part === "ночи" && h === 12) h = 0;
    if (part === "дня" && h === 24) h = 12;
    time = `${pad(h % 24)}:00`;
    found.push(`в ${h % 24}:00`);
  })) {
    /* готово */
  } else if (take(/\s(?:в|к)\s+(\d{1,2})\s+час(?:ов|а)?(?=[\s.,!?]|$)/i, (m) => {
    const h = Number(m[1]);
    if (h < 24) { time = `${pad(h)}:00`; found.push(`в ${h}:00`); }
  })) {
    /* готово */
  } else if (take(/\sутром(?=[\s.,!?]|$)/i, () => { time = "09:00"; found.push("утром"); })) {
    /* готово */
  } else if (take(/\sвечером(?=[\s.,!?]|$)/i, () => { time = "19:00"; found.push("вечером"); })) {
    /* готово */
  }

  // день
  if (!date) {
    if (take(/\sпослезавтра(?=[\s.,!?]|$)/i, () => { date = addDaysKey(today, 2); found.push("послезавтра"); })) { /* */ }
    else if (take(/\sзавтра(?=[\s.,!?]|$)/i, () => { date = addDaysKey(today, 1); found.push("завтра"); })) { /* */ }
    else if (take(/\sсегодня(?=[\s.,!?]|$)/i, () => { date = today; found.push("сегодня"); })) { /* */ }
    else if (take(/\sчерез\s+(\d{1,3})\s+(?:дн(?:я|ей)|день)(?=[\s.,!?]|$)/i, (m) => { date = addDaysKey(today, Number(m[1])); found.push(`через ${m[1]} дн.`); })) { /* */ }
    else if (take(/\sчерез\s+(\d{1,2})\s+недел[а-яё]+(?=[\s.,!?]|$)/i, (m) => { date = addDaysKey(today, 7 * Number(m[1])); found.push(`через ${m[1]} нед.`); })) { /* */ }
    else if (take(/\sчерез\s+недел[а-яё]+(?=[\s.,!?]|$)/i, () => { date = addDaysKey(today, 7); found.push("через неделю"); })) { /* */ }
    else if (take(/\s(?:на|в)\s+выходн[а-яё]+(?=[\s.,!?]|$)/i, () => { date = nextWeekend(today); found.push("на выходных"); })) { /* */ }
    else if (take(/\s(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+(\d{4}))?(?=[\s.,!?]|$)/i, (m) => {
      const d = Number(m[1]), mo = MONTHS.indexOf(m[2]!.toLowerCase());
      let y = m[3] ? Number(m[3]) : now.getFullYear();
      let cand = new Date(y, mo, d);
      if (!m[3] && keyOf(cand) < today) cand = new Date(y + 1, mo, d);
      if (cand.getMonth() === mo) { date = keyOf(cand); found.push(`${d} ${m[2]}`); }
    })) { /* */ }
    else if (take(/\s(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?=[\s.,!?]|$)/i, (m) => {
      const d = Number(m[1]), mo = Number(m[2]) - 1;
      let y = m[3] ? Number(m[3].length === 2 ? "20" + m[3] : m[3]) : now.getFullYear();
      let cand = new Date(y, mo, d);
      if (!m[3] && keyOf(cand) < today) cand = new Date(y + 1, mo, d);
      if (cand.getMonth() === mo && mo >= 0 && mo < 12 && d >= 1) { date = keyOf(cand); found.push(`${pad(d)}.${pad(mo + 1)}`); }
    })) { /* */ }
    else {
      for (const [re, wd] of WEEKDAYS) {
        const m = s.match(new RegExp(`\\s(?:в|во|на)\\s+${re.source}`, "i"));
        if (m) {
          date = nextWeekday(today, wd);
          found.push(m[0].trim());
          s = s.replace(m[0], " ");
          break;
        }
      }
    }
  }

  // время без дня: сегодня, а если оно уже прошло, то завтра
  if (time && !date && !someday) {
    const nowHM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    date = time > nowHM ? today : addDaysKey(today, 1);
  }
  // повтор без дня: первое подходящее число
  if (repeat && !date) {
    if (repeat === "weekdays") { let d = today; while ([0, 6].includes(weekdayOf(d))) d = addDaysKey(d, 1); date = d; }
    else if (repeat === "weekends") date = nextWeekend(today);
    else date = today;
  }
  if (someday) { date = null; time = null; repeat = null; }

  let title = s.replace(/\s+/g, " ").replace(/\s+([.,!?])/g, "$1").replace(/^[\s,.\-–—]+|[\s,.\-–—]+$/g, "").trim();
  if (!title) title = input.trim();
  else title = title.charAt(0).toUpperCase() + title.slice(1);
  return { title, date, time, repeat, someday, found };
}
