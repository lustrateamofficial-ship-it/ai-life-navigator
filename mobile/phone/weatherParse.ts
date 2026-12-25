// Прогноз погоды отдельно для дня и для ночи. Чистые функции, без сети и хранилища.
// Время приходит местное ("2026-12-24T14:00") и сравнивается как строка: формат фиксированный.

export interface Part {
  tmin: number;
  tmax: number;
  feels: number | null; // как ощущается (в среднем)
  code: number;
  pop: number | null; // вероятность осадков, %
  wind: number | null; // порывы/ветер, макс. м/с
}

export interface Hourly {
  time: string[];
  temp: Array<number | null>;
  feels: Array<number | null>;
  code: Array<number | null>;
  pop: Array<number | null>;
  wind: Array<number | null>;
}

const hourOf = (t: string) => t.slice(0, 13);

function pickCode(codes: number[]): number {
  if (!codes.length) return -1;
  const count = new Map<number, number>();
  for (const c of codes) count.set(c, (count.get(c) ?? 0) + 1);
  const top = (list: number[]) => [...new Set(list)].sort((a, b) => (count.get(b) ?? 0) - (count.get(a) ?? 0) || b - a)[0]!;
  // осадки в трёх часах и больше важнее «в основном ясно»: человеку нужен зонт, а не средний балл облачности
  const wet = codes.filter((c) => c >= 51);
  if (wet.length >= 3) return top(wet);
  return top(codes);
}

export function summarizePart(h: Hourly, from: string, to: string): Part | null {
  // from включительно, to не включительно; обе — "YYYY-MM-DDTHH"
  const idx: number[] = [];
  h.time.forEach((t, i) => {
    const k = hourOf(t);
    if (k >= from && k < to && typeof h.temp[i] === "number") idx.push(i);
  });
  if (!idx.length) return null;
  const nums = (a: Array<number | null>) => idx.map((i) => a[i]).filter((x): x is number => typeof x === "number");
  const temps = nums(h.temp);
  const feels = nums(h.feels);
  const pops = nums(h.pop);
  const winds = nums(h.wind);
  return {
    tmin: Math.round(Math.min(...temps)),
    tmax: Math.round(Math.max(...temps)),
    feels: feels.length ? Math.round(feels.reduce((a, b) => a + b, 0) / feels.length) : null,
    code: pickCode(nums(h.code)),
    pop: pops.length ? Math.round(Math.max(...pops)) : null,
    wind: winds.length ? Math.round(Math.max(...winds)) : null,
  };
}

function nextDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const x = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return x.toISOString().slice(0, 10);
}

// День — от восхода до заката. Ночь — от заката этого дня до восхода следующего.
export function dayAndNight(h: Hourly, date: string, sunrise: string | undefined, sunset: string | undefined, nextSunrise: string | undefined): { day: Part | null; night: Part | null } {
  const rise = sunrise ? hourOf(sunrise) : `${date}T07`;
  const set = sunset ? hourOf(sunset) : `${date}T19`;
  const nextRise = nextSunrise ? hourOf(nextSunrise) : `${nextDay(date)}T07`;
  return { day: summarizePart(h, rise, set), night: summarizePart(h, set, nextRise) };
}
