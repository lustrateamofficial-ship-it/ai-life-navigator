import { describe, it, expect } from "vitest";
import { dayAndNight, summarizePart, type Hourly } from "../phone/weatherParse";

// Два дня по часам: 24-е и 25-е декабря. Днём (08–16) пасмурно +2…+5, вечером и ночью ясно и мороз.
function hours(): Hourly {
  const time: string[] = [];
  const temp: number[] = [];
  const feels: number[] = [];
  const code: number[] = [];
  const pop: number[] = [];
  const wind: number[] = [];
  for (const d of ["2026-12-24", "2026-12-25"]) {
    for (let h = 0; h < 24; h++) {
      time.push(`${d}T${String(h).padStart(2, "0")}:00`);
      const day = h >= 8 && h < 16;
      temp.push(day ? 2 + Math.min(h - 8, 3) : -3 + (h % 3));
      feels.push(day ? 0 : -8);
      code.push(day ? 3 : 0);
      pop.push(day ? (h === 12 ? 60 : 10) : 0);
      wind.push(day ? 9 : 3);
    }
  }
  return { time, temp, feels, code, pop, wind };
}

describe("погода: день и ночь", () => {
  const h = hours();
  const r = dayAndNight(h, "2026-12-24", "2026-12-24T08:10", "2026-12-24T16:05", "2026-12-25T08:11");
  it("день считается от восхода до заката", () => {
    expect(r.day!.tmin).toBe(2);
    expect(r.day!.tmax).toBe(5);
    expect(r.day!.code).toBe(3);
    expect(r.day!.pop).toBe(60);
    expect(r.day!.wind).toBe(9);
  });
  it("ночь идёт от заката до следующего восхода и холоднее", () => {
    expect(r.night!.tmax <= -1).toBe(true);
    expect(r.night!.tmin).toBe(-3);
    expect(r.night!.code).toBe(0);
    expect(r.night!.feels).toBe(-8);
  });
  it("ночь не захватывает дневные часы следующего дня", () => {
    expect(r.night!.tmax < 0).toBe(true);
  });
  it("без данных за период возвращается null", () => {
    expect(summarizePart(h, "2027-01-01T00", "2027-01-01T08")).toBe(null);
  });
  it("если восход и закат неизвестны, берутся 07 и 19 часов", () => {
    const x = dayAndNight(h, "2026-12-24", undefined, undefined, undefined);
    expect(x.day!.tmax).toBe(5);
    expect(x.night).not.toBe(null);
  });
  it("три часа дождя важнее «в основном ясно»", () => {
    const hh = hours();
    for (const i of [10, 11, 12]) hh.code[i] = 61;
    const y = dayAndNight(hh, "2026-12-24", "2026-12-24T08:10", "2026-12-24T16:05", undefined);
    expect(y.day!.code).toBe(61);
  });
  it("один час дождя среди пасмурных часов не меняет картину дня", () => {
    const hh = hours();
    hh.code[12] = 61;
    const y = dayAndNight(hh, "2026-12-24", "2026-12-24T08:10", "2026-12-24T16:05", undefined);
    expect(y.day!.code).toBe(3);
  });
});
