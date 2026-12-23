import { describe, it, expect } from "vitest";
import { keywords, parseMentorOutput, pickRelevantEntries, mentorCrisisText, shortDate } from "../services/ai/mentorCore.js";

const src = [
  { id: "З1", date: "18 дек", text: "лёг в 1:30, утром еле встал" },
  { id: "З2", date: "20 дек", text: "пропустил зарядку" },
];

describe("parseMentorOutput", () => {
  it("превращает метки записей в источники и убирает их из текста", () => {
    const r = parseMentorOutput("Ты ложишься поздно [З1]. Это система, а не лень.", src);
    expect(r.reply).toBe("Ты ложишься поздно. Это система, а не лень.");
    expect(r.sources.map((s) => s.id)).toEqual(["З1"]);
    expect(r.step).toBeNull();
  });
  it("выделяет строку ШАГ в конце", () => {
    const r = parseMentorOutput("Начни с вечера.\nШАГ: положи форму у кровати", src);
    expect(r.reply).toBe("Начни с вечера.");
    expect(r.step).toBe("положи форму у кровати");
  });
  it("выбрасывает метку, которой нет в контексте, и не дублирует источник", () => {
    const r = parseMentorOutput("Раз [З2] и два [З2], но [З9] не было.", src);
    expect(r.sources.map((s) => s.id)).toEqual(["З2"]);
    expect(r.reply).not.toContain("З9");
    expect(r.reply).not.toContain("[");
  });
  it("не ломается на пустом ответе и на обрамлении markdown", () => {
    expect(parseMentorOutput("", src).reply).toBe("");
    expect(parseMentorOutput("```\nПривет\n```", src).reply).toBe("Привет");
  });
});

describe("pickRelevantEntries", () => {
  const mk = (id: string, content: string, day: number) => ({ id, content, createdAt: new Date(Date.UTC(2026, 10, day)) });
  it("берёт записи, у которых хотя бы два общих слова с запросом", () => {
    const entries = [mk("a", "Опять поздно лёг, утром зарядка не получилась", 3), mk("b", "Купил хлеб и молоко", 4)];
    const r = pickRelevantEntries(entries, "не пошёл на зарядку, поздно лёг вчера", 3);
    expect(r.map((e) => e.id)).toEqual(["a"]);
  });
  it("пустой запрос или n=0 ничего не даёт", () => {
    expect(pickRelevantEntries([mk("a", "поздно зарядка", 1)], "", 3)).toEqual([]);
    expect(pickRelevantEntries([mk("a", "поздно зарядка", 1)], "поздно зарядка", 0)).toEqual([]);
  });
});

describe("прочее", () => {
  it("keywords игнорирует короткие слова и ё", () => {
    expect([...keywords("Ёлка и дом, зарядка")]).toEqual(["елка", "заряд"]);
  });
  it("кризисный текст даёт номера для Украины и не обещает лишнего", () => {
    const t = mentorCrisisText("Europe/Kyiv");
    expect(t).toContain("7333");
    expect(t).toContain("112");
    expect(t).toContain("не специалист");
  });
  it("shortDate", () => {
    expect(shortDate(new Date(Date.UTC(2026, 11, 18)))).toBe("18 дек");
  });
});
