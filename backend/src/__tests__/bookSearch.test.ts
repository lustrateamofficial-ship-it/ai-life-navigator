import { describe, it, expect } from "vitest";
import { bestExcerpt, bm25Candidates, buildIndex, cosineRank, fuse, searchIndex, stems, type Passage } from "../services/ai/bookSearch.js";
import { parseMentorOutput } from "../services/ai/mentorCore.js";
import { l2normalize } from "../services/ai/bookEmbeddings.js";

const P = (i: number, chapter: string, text: string, bookId = "b1"): Passage => ({ id: `${bookId}:${i}`, bookId, bookTitle: "Книга", author: "Автор", chapter, idx: i, text });
const corpus: Passage[] = [
  P(0, "Сон", "Поздно ложиться спать значит терять утро. Режим сна важнее силы воли: тот, кто ложится вовремя, встаёт без борьбы."),
  P(1, "Сон", "Вечерний ритуал помогает уснуть: выключи экран, приготовь вещи на утро, запиши план. Сон начинается вечером."),
  P(2, "Сон", "Третий отрывок про сон и режим: ложись и вставай в одно и то же время, даже в выходные."),
  P(3, "Деньги", "Бюджет складывается из доходов и расходов. Ведите учёт каждой траты и откладывайте часть дохода сразу."),
  P(4, "Страх", "Страх неудачи мешает начать. Сделай первый маленький шаг, и тревога уменьшится: действие лечит сомнение."),
];
const ix = buildIndex(corpus);

describe("stems", () => {
  it("отбрасывает короткие и служебные слова, режет до основы", () => {
    expect(stems("Это очень Поздно ложиться, чтобы ёлки")).toEqual(["поздн", "ложит", "елки"]);
  });
});

describe("searchIndex", () => {
  it("находит отрывок про сон по словам человека", () => {
    const r = searchIndex(ix, [{ text: "не могу встать утром, поздно ложусь спать", weight: 1 }], 3);
    expect(r[0]!.chapter).toBe("Сон");
  });
  it("переписанный запрос находит то, чего нет в словах человека", () => {
    const r = searchIndex(ix, [{ text: "не могу начать, мне страшно", weight: 1 }, { text: "первый маленький шаг тревога сомнение", weight: 1 }], 3);
    expect(r[0]!.id).toBe("b1:4");
  });
  it("ничего подходящего — пустой ответ, а не случайный отрывок", () => {
    expect(searchIndex(ix, [{ text: "погода космос ракета океан", weight: 1 }], 3)).toEqual([]);
    expect(searchIndex(ix, [{ text: "", weight: 1 }], 3)).toEqual([]);
  });
  it("из одной главы не больше двух отрывков", () => {
    const r = searchIndex(ix, [{ text: "сон режим ложиться вечером утро", weight: 1 }], 5);
    expect(r.filter((p) => p.chapter === "Сон").length).toBeLessThanOrEqual(2);
  });
  it("пустая библиотека не ломается", () => {
    expect(searchIndex(buildIndex([]), [{ text: "сон режим", weight: 1 }], 3)).toEqual([]);
  });
});

describe("метки книг в ответе", () => {
  const books = [{ id: "К1", book: "Книга", author: "Автор", chapter: "Сон", text: "Режим сна важнее силы воли." }];
  it("метка [К1] становится карточкой и пропадает из текста", () => {
    const r = parseMentorOutput("Автор советует начать с сна [К1]. Это работает.", [], books);
    expect(r.reply).toBe("Автор советует начать с сна. Это работает.");
    expect(r.books.map((b) => b.id)).toEqual(["К1"]);
  });
  it("выдуманная метка К5 убирается, записи и книги не путаются", () => {
    const r = parseMentorOutput("Раз [З1], два [К5], три [К1].", [{ id: "З1", date: "1 янв", text: "запись" }], books);
    expect(r.sources.map((s) => s.id)).toEqual(["З1"]);
    expect(r.books.map((b) => b.id)).toEqual(["К1"]);
    expect(r.reply).not.toContain("К5");
  });
});

describe("bestExcerpt", () => {
  const text = "Первое предложение совсем о другом, оно длинное и пустое, чтобы занять место в начале отрывка. Второе тоже про погоду и прогулки по лесу в выходные. Страх неудачи мешает начать, поэтому сделай первый маленький шаг. Последнее предложение про обед и чай, которое нам не нужно, но оно есть, и оно длинное тоже.";
  it("берёт предложение с нужными словами, а не начало", () => {
    const r = bestExcerpt(text, ["страх мешает начать"], 140);
    expect(r.startsWith("Страх неудачи мешает начать")).toBe(true);
    expect(r.length <= 141).toBe(true);
  });
  it("короткий текст возвращается целиком", () => {
    expect(bestExcerpt("Коротко и ясно.", ["ясно"], 200)).toBe("Коротко и ясно.");
  });
});

// Векторы для тестов: оси — «сон», «деньги», «страх». Так проверяется поиск по смыслу без слов в общем.
const AX = { sleep: 0, money: 1, fear: 2 } as const;
const vec = (...xs: Array<[keyof typeof AX, number]>) => {
  const v = [0, 0, 0];
  for (const [k, w] of xs) v[AX[k]] = w;
  return l2normalize(v);
};
const vectors = new Map([
  ["b1:0", vec(["sleep", 1])],
  ["b1:1", vec(["sleep", 1], ["fear", 0.2])],
  ["b1:2", vec(["sleep", 1])],
  ["b1:3", vec(["money", 1])],
  ["b1:4", vec(["fear", 1])],
]);

describe("поиск по смыслу", () => {
  it("l2normalize даёт вектор единичной длины", () => {
    const v = l2normalize([3, 4]);
    expect(Math.round(Math.hypot(v[0]!, v[1]!) * 1000)).toBe(1000);
  });
  it("cosineRank ставит ближайший по смыслу первым", () => {
    const r = cosineRank(vectors, [{ v: vec(["fear", 1]), weight: 1 }]);
    expect(r[0]!.id).toBe("b1:4");
  });
  it("находит место, у которого нет ни одного общего слова с запросом", () => {
    // «боюсь приступить» — слов из отрывка про страх тут нет, по словам не находится ничего
    const words = bm25Candidates(ix, [{ text: "боюсь приступить", weight: 1 }]);
    expect(words).toEqual([]);
    const sem = cosineRank(vectors, [{ v: vec(["fear", 1]), weight: 1 }]);
    expect(fuse(ix, words, sem, 3).map((p) => p.id)).toEqual(["b1:4"]);
  });
  it("место, найденное обоими способами, выше найденного одним", () => {
    const words = bm25Candidates(ix, [{ text: "первый маленький шаг тревога", weight: 1 }]);
    const sem = cosineRank(vectors, [{ v: vec(["fear", 1], ["sleep", 0.3]), weight: 1 }]);
    expect(fuse(ix, words, sem, 3)[0]!.id).toBe("b1:4");
  });
  it("ничего похожего по смыслу и по словам — пусто", () => {
    const sem = cosineRank(vectors, [{ v: l2normalize([-1, -1, -1]), weight: 1 }]);
    expect(fuse(ix, [], sem, 3)).toEqual([]);
  });
  it("слабое сходство ниже порога не берётся", () => {
    const sem = cosineRank(vectors, [{ v: vec(["fear", 0.4], ["money", 1]), weight: 1 }]);
    // лучший — «деньги» (cos ≈ 0.93), страх (≈ 0.37) далеко позади и отбрасывается
    expect(fuse(ix, [], sem, 3).map((p) => p.id)).toEqual(["b1:3"]);
  });
});
