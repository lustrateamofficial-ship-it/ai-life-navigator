import { describe, it, expect } from "vitest";
import { greetingText, habitGapDays, plural } from "../phone/mentor";

describe("наставник: приветствие", () => {
  const at = (h: number, m: number) => new Date(2026, 11, 22, h, m); // вторник
  it("называет день, время, закрытые задачи, просрочку и пропущенную привычку", () => {
    const t = greetingText({ now: at(22, 49), doneToday: 3, open: 4, overdue: 1, missedHabits: [{ title: "Зарядка", days: 4 }] });
    expect(t).toContain("вторник, 22:49");
    expect(t).toContain("3 задачи закрыты");
    expect(t).toContain("Просрочено: 1");
    expect(t).toContain("«Зарядка» ты пропускаешь уже 4 дня");
    expect(t.endsWith("?")).toBe(true);
  });
  it("без закрытых задач говорит об открытых", () => {
    expect(greetingText({ now: at(9, 5), doneToday: 0, open: 5, overdue: 0, missedHabits: [] })).toContain("Закрытых задач сегодня пока нет, открытых 5");
  });
  it("когда данных нет совсем, не выдумывает и просит рассказать о себе", () => {
    const t = greetingText({ now: at(9, 5), doneToday: 0, open: 0, overdue: 0, missedHabits: [] });
    expect(t).toContain("мало знаю");
    expect(t).not.toContain("Просрочено");
  });
});

describe("наставник: склонения и пропуски", () => {
  it("plural", () => {
    expect(plural(1, ["день", "дня", "дней"])).toBe("день");
    expect(plural(2, ["день", "дня", "дней"])).toBe("дня");
    expect(plural(5, ["день", "дня", "дней"])).toBe("дней");
    expect(plural(11, ["день", "дня", "дней"])).toBe("дней");
    expect(plural(21, ["день", "дня", "дней"])).toBe("день");
  });
  it("habitGapDays: дни с последней отметки", () => {
    expect(habitGapDays(["2026-12-18", "2026-12-20"], "2026-12-22")).toBe(2);
    expect(habitGapDays(["2026-12-22"], "2026-12-22")).toBe(0);
  });
  it("habitGapDays: без отметок считает от начала привычки, без начала даёт 0", () => {
    expect(habitGapDays([], "2026-12-22", "2026-12-19")).toBe(3);
    expect(habitGapDays([], "2026-12-22", null)).toBe(0);
  });
  it("habitGapDays: переход через месяц и год", () => {
    expect(habitGapDays(["2026-12-30"], "2027-01-02")).toBe(3);
  });
});
