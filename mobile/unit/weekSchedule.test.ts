import { describe, it, expect } from "vitest";
import { checkDay, normTime, normalizeItems, parseAiDay } from "../../backend/src/services/ai/scheduleCore";
import { copyDay, dayItems, dueBetween, emptySchedule, normalizeSchedule, setDay, upcoming } from "../phone/weekSchedule";

const it1 = (time: string, title: string, end: string | null = null, remind = true) => ({ time, end, title, remind });

describe("normTime", () => {
  it("приводит к ЧЧ:ММ", () => {
    expect(normTime("7:30")).toBe("07:30");
    expect(normTime("07.30")).toBe("07:30");
    expect(normTime("24:00")).toBe(null);
    expect(normTime("abc")).toBe(null);
    expect(normTime(5)).toBe(null);
  });
});

describe("normalizeItems", () => {
  it("сортирует, убирает дубли и мусор", () => {
    const r = normalizeItems([it1("9:00", "Работа"), it1("07:00", "Подъём"), it1("07:00", "подъём"), { time: "xx", title: "Ошибка" }, { time: "10:00", title: "" }, null]);
    expect(r.map((x) => x.time + " " + x.title)).toEqual(["07:00 Подъём", "09:00 Работа"]);
  });
  it("конец раньше начала отбрасывается", () => {
    expect(normalizeItems([it1("10:00", "Дело", "09:00")])[0]!.end).toBe(null);
  });
});

describe("checkDay", () => {
  it("находит пересечение", () => {
    const n = checkDay([it1("09:00", "Работа", "18:00"), it1("12:00", "Обед"), it1("17:00", "Спортзал", "19:00")]);
    expect(n.filter((x) => /пересекаются/.test(x.text))).toHaveLength(1);
    expect(n.some((x) => /Обед/.test(x.text) && /пересекаются/.test(x.text))).toBe(false);
  });
  it("обед посреди работы не пересечение", () => {
    expect(checkDay([it1("09:00", "Работа", "18:00"), it1("12:00", "Обед")]).some((x) => /пересекаются/.test(x.text))).toBe(false);
  });
  it("мало сна", () => {
    const n = checkDay([it1("06:00", "Подъём"), it1("08:00", "Завтрак"), it1("13:00", "Обед"), it1("23:30", "Отбой")]);
    expect(n.some((x) => /Сна получается 6 ч 30 мин/.test(x.text))).toBe(true);
  });
  it("сон считается по подъёму следующего дня", () => {
    const n = checkDay([it1("08:00", "Подъём"), it1("09:00", "Завтрак"), it1("23:00", "Отбой")], [it1("06:00", "Подъём")]);
    expect(n.some((x) => /Сна получается 7 ч/.test(x.text))).toBe(false);
    expect(n.some((x) => /Сна получается 7 ч|Меньше 7/.test(x.text))).toBe(false);
  });
  it("долго без еды", () => {
    const n = checkDay([it1("07:00", "Подъём"), it1("08:00", "Завтрак"), it1("15:00", "Обед"), it1("23:00", "Отбой")]);
    expect(n.some((x) => x.level === "warn" && /без еды/.test(x.text))).toBe(true);
  });
  it("пустой день", () => {
    expect(checkDay([])[0]!.text).toMatch(/пустой/);
  });
});

describe("parseAiDay", () => {
  it("достаёт JSON из обрамления", () => {
    const r = parseAiDay('```json\n{"items":[{"time":"7:00","title":"Подъём"}],"notes":["Проверь"],"suggest":[{"time":"22:30","title":"Чистка зубов"}]}\n```');
    expect(r.items).toHaveLength(1);
    expect(r.notes).toEqual(["Проверь"]);
    expect(r.suggest[0]!.title).toBe("Чистка зубов");
  });
  it("мусор не ломает", () => {
    expect(parseAiDay("извините").items).toEqual([]);
    expect(parseAiDay("{плохо").items).toEqual([]);
  });
});

describe("хранилище недели", () => {
  const day = [it1("07:00", "Подъём"), it1("08:00", "Завтрак", null, false)];
  it("setDay/copyDay", () => {
    let s = setDay(emptySchedule(), 1, day);
    s = copyDay(s, 1, [2, 3, 1]);
    expect(dayItems(s, 2).map((x) => x.title)).toEqual(["Подъём", "Завтрак"]);
    expect(dayItems(s, 3)[0]!.id).not.toBe(dayItems(s, 2)[0]!.id);
    expect(dayItems(setDay(s, 2, []), 2)).toEqual([]);
  });
  it("normalizeSchedule сохраняет id и чистит мусор", () => {
    const s = setDay(emptySchedule(), 1, day);
    const again = normalizeSchedule(JSON.parse(JSON.stringify(s)));
    expect(dayItems(again, 1)[0]!.id).toBe(dayItems(s, 1)[0]!.id);
    expect(normalizeSchedule("x").days).toEqual({});
  });
  it("upcoming: только пункты с напоминанием, по порядку", () => {
    const s = setDay(emptySchedule(), 1, day); // понедельник
    const mon = new Date(2026, 11, 28, 6, 0); // 28.12.2026 — понедельник
    const u = upcoming(s, mon, 8);
    expect(u.map((o) => o.title)).toEqual(["Подъём", "Подъём"]);
    expect(u[0]!.at.getDate()).toBe(28);
    expect(u[1]!.at.getDate()).toBe(4);
  });
  it("dueBetween: ловит только наступившее", () => {
    const s = setDay(emptySchedule(), 1, day);
    const a = new Date(2026, 11, 28, 6, 59, 40), b = new Date(2026, 11, 28, 7, 0, 10);
    expect(dueBetween(s, a, b).map((o) => o.title)).toEqual(["Подъём"]);
    expect(dueBetween(s, b, new Date(2026, 11, 28, 7, 30))).toEqual([]);
  });
});
