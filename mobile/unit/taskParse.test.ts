import { describe, it, expect } from "vitest";
import { parseTaskText, keyOf, nextWeekday, addDaysKey } from "../phone/taskParse";

// Среда, 23 декабря 2026, 10:30 по местному времени.
const NOW = new Date(2026, 11, 23, 10, 30);

describe("разбор быстрого ввода задачи", () => {
  it("без слов о сроке название остаётся как есть", () => {
    const p = parseTaskText("купить хлеб", NOW);
    expect(p.title).toBe("Купить хлеб");
    expect(p.date).toBe(null);
    expect(p.time).toBe(null);
    expect(p.found).toEqual([]);
  });
  it("«завтра в 18:00»", () => {
    const p = parseTaskText("Позвонить маме завтра в 18:00", NOW);
    expect(p.title).toBe("Позвонить маме");
    expect(p.date).toBe("2026-12-24");
    expect(p.time).toBe("18:00");
  });
  it("«в пятницу» в среду даёт ближайшую пятницу", () => {
    expect(parseTaskText("Отчёт в пятницу", NOW).date).toBe("2026-12-25");
  });
  it("«в среду» в среду даёт следующую неделю", () => {
    expect(parseTaskText("Врач в среду", NOW).date).toBe("2026-12-30");
  });
  it("«через 3 дня» и «через неделю» и «через 2 недели»", () => {
    expect(parseTaskText("Позвонить через 3 дня", NOW).date).toBe("2026-12-26");
    expect(parseTaskText("Платёж через неделю", NOW).date).toBe("2026-12-30");
    expect(parseTaskText("Анализы через 2 недели", NOW).date).toBe("2027-01-06");
  });
  it("дата словами и точками", () => {
    expect(parseTaskText("Концерт 5 января", NOW).date).toBe("2027-01-05");
    expect(parseTaskText("Концерт 5 января", NOW).title).toBe("Концерт");
    expect(parseTaskText("Счёт 30.12", NOW).date).toBe("2026-12-30");
    expect(parseTaskText("Счёт 1.1.2028", NOW).date).toBe("2028-01-01");
  });
  it("прошедшая дата этого года уходит на следующий год", () => {
    expect(parseTaskText("Поздравить 10 декабря", NOW).date).toBe("2027-12-10");
  });
  it("время словами: «в 7 вечера», «в 9 утра», «вечером»", () => {
    expect(parseTaskText("Ужин завтра в 7 вечера", NOW).time).toBe("19:00");
    expect(parseTaskText("Зарядка завтра в 9 утра", NOW).time).toBe("09:00");
    expect(parseTaskText("Прогулка вечером", NOW).time).toBe("19:00");
  });
  it("время без дня: сегодня, если ещё не прошло, иначе завтра", () => {
    expect(parseTaskText("Позвонить в 18:00", NOW).date).toBe("2026-12-23");
    expect(parseTaskText("Позвонить в 8:00", NOW).date).toBe("2026-12-24");
  });
  it("повторы", () => {
    expect(parseTaskText("Зарядка каждый день", NOW).repeat).toBe("daily");
    expect(parseTaskText("Планёрка по будням в 10:00", NOW).repeat).toBe("weekdays");
    const w = parseTaskText("Уборка каждую пятницу", NOW);
    expect(w.repeat).toBe("weekly");
    expect(w.date).toBe("2026-12-25");
    expect(w.title).toBe("Уборка");
  });
  it("«на выходных» — ближайшая суббота", () => {
    expect(parseTaskText("Гараж на выходных", NOW).date).toBe("2026-12-26");
  });
  it("«когда-нибудь» убирает срок", () => {
    const p = parseTaskText("Выучить гитару когда-нибудь", NOW);
    expect(p.someday).toBe(true);
    expect(p.date).toBe(null);
    expect(p.title).toBe("Выучить гитару");
  });
  it("если вся строка — срок, название остаётся исходным", () => {
    expect(parseTaskText("завтра", NOW).title).toBe("завтра");
  });
  it("слова внутри названия не принимаются за срок", () => {
    expect(parseTaskText("Купить завтрак", NOW).date).toBe(null);
    expect(parseTaskText("Прочитать про пятницу 13", NOW).title.includes("13")).toBe(true);
  });
  it("вспомогательные даты считаются через границы месяца и года", () => {
    expect(addDaysKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(nextWeekday("2026-12-23", 1)).toBe("2026-12-28");
    expect(keyOf(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});
