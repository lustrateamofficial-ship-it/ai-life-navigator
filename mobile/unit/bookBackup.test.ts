import { describe, it, expect } from "vitest";
import { cleanBackupBooks, packBooks, packVector, unpackVector, VECTOR_SPEC } from "../phone/bookBackup";
import type { Passage } from "../../backend/src/services/ai/bookSearch";

const meta = (id: string) => ({ id, title: "Книга " + id, author: "Автор", addedAt: 5, chapters: 1, passages: 2, chars: 80, voice: "Портрет", voiceEdited: false });
const pas = (bookId: string, idx: number): Passage => ({ id: `${bookId}:${idx}`, bookId, bookTitle: "Книга " + bookId, author: "Автор", chapter: "Глава", idx, text: "Текст отрывка номер " + idx + ", достаточно длинный для проверки" });
const unit = (seed: number) => {
  const v = new Float32Array(768);
  for (let i = 0; i < 768; i++) v[i] = Math.sin(seed * 31 + i * 0.7);
  let s = 0;
  for (const x of v) s += x * x;
  const n = Math.sqrt(s);
  return v.map((x) => x / n) as Float32Array;
};
const cos = (a: Float32Array, b: Float32Array) => a.reduce((s, x, i) => s + x * b[i]!, 0);

describe("книги в резервной копии", () => {
  it("вектор после сжатия остаётся почти тем же (похожесть > 0.999)", () => {
    const v = unit(1);
    const back = unpackVector(packVector(v))!;
    expect(back.length).toBe(768);
    expect(cos(v, back) > 0.999).toBe(true);
  });
  it("вектор сжимается до ~1 КБ", () => {
    expect(packVector(unit(2)).length < 1100).toBe(true);
  });
  it("повреждённый вектор не читается, а не ломает восстановление", () => {
    expect(unpackVector("!!!")).toBe(null);
    expect(unpackVector(btoa("short"))).toBe(null);
  });
  it("упаковка кладёт векторы по порядку отрывков, пустая строка там, где вектора нет", () => {
    const vecs = new Map([["a:1", unit(3)]]);
    const [b] = packBooks([meta("a")], [pas("a", 1), pas("a", 0)], vecs);
    expect(b!.passages.map((p) => p.text.includes("номер 0"))).toEqual([true, false]);
    expect(b!.vectors![0]).toBe("");
    expect(b!.vectors![1]!.length > 100).toBe(true);
    expect(b!.vspec).toBe(VECTOR_SPEC);
  });
  it("без векторов поля vectors в копии нет", () => {
    const [b] = packBooks([meta("a")], [pas("a", 0)]);
    expect("vectors" in b!).toBe(false);
  });
  it("разбор копии отбрасывает мусор и чужую версию векторов", () => {
    const good = packBooks([meta("a")], [pas("a", 0)], new Map([["a:0", unit(4)]]))[0]!;
    const out = cleanBackupBooks([null, 7, { title: "", passages: [] }, { ...good, vspec: "другая-модель:3:i8" }, good]);
    expect(out.length).toBe(2);
    expect(out[0]!.vectors).toBe(undefined);
    expect(out[1]!.vectors!.length).toBe(1);
  });
});
