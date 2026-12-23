import { describe, it, expect } from "vitest";
import { deflateRawSync } from "node:zlib";
import { BookError, htmlToBlocks, inflateRaw, parseEpub, readZip, toPassages, voiceSample } from "../phone/epubRead";

// ---- маленький сборщик zip для тестов (сжатие настоящее, как в книгах)
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function zip(files: Array<{ name: string; text: string; store?: boolean }>): ArrayBuffer {
  const enc = new TextEncoder();
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let off = 0;
  for (const f of files) {
    const raw = enc.encode(f.text);
    const data = f.store ? Buffer.from(raw) : deflateRawSync(raw);
    const name = Buffer.from(enc.encode(f.name));
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(f.store ? 0 : 8, 8);
    lh.writeUInt32LE(crc32(raw), 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(name.length, 26);
    parts.push(lh, name, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(f.store ? 0 : 8, 10);
    ch.writeUInt32LE(crc32(raw), 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(off, 42);
    central.push(ch, name);
    off += lh.length + name.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(off, 16);
  const all = Buffer.concat([...parts, cd, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

const CONTAINER = `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;
const OPF = (spine: string[]) => `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Тестовая &amp; книга</dc:title><dc:creator>Иван Петров</dc:creator></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${spine.map((s) => `<item id="${s}" href="${s}.xhtml" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine>${["nav", ...spine].map((s) => `<itemref idref="${s}"/>`).join("")}</spine></package>`;
const para = (n: number, topic: string) => Array.from({ length: n }, (_, i) => `<p>${topic} — это предложение номер ${i + 1}, в нём достаточно слов, чтобы текст считался настоящим абзацем книги.</p>`).join("\n");

function epub(extra: Array<{ name: string; text: string }> = []) {
  return zip([
    { name: "mimetype", text: "application/epub+zip", store: true },
    { name: "META-INF/container.xml", text: CONTAINER },
    { name: "OEBPS/content.opf", text: OPF(["c1", "c2"]) },
    { name: "OEBPS/nav.xhtml", text: `<html><body><nav epub:type="toc"><ol><li>Глава один</li></ol></nav></body></html>` },
    { name: "OEBPS/c1.xhtml", text: `<html><head><title>Тестовая</title></head><body><h1>Утро</h1><span epub:type="pagebreak" id="p1">17</span>${para(8, "Утренний ритуал")}<h2>Сон</h2>${para(8, "Ранний сон")}</body></html>` },
    { name: "OEBPS/c2.xhtml", text: `<html><head><title>Вечер</title></head><body>${para(10, "Вечерний покой")}</body></html>` },
    ...extra,
  ]);
}

// Код ошибки разбора книги или «ok», если ошибки нет.
async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof BookError ? e.code : "other";
  }
}

describe("inflateRaw (запасная распаковка)", () => {
  const text = Buffer.from("Привет, мир! Это проверка распаковки. ".repeat(400) + "конец", "utf8");
  it("совпадает с zlib на сжатии разной силы", () => {
    for (const level of [0, 1, 6, 9]) {
      const packed = deflateRawSync(text, { level });
      expect(Buffer.from(inflateRaw(new Uint8Array(packed))).equals(text)).toBe(true);
    }
  });
  it("короткая строка (фиксированные коды)", () => {
    const t = Buffer.from("абв");
    expect(Buffer.from(inflateRaw(new Uint8Array(deflateRawSync(t)))).toString()).toBe("абв");
  });
  it("обрезанные данные дают ошибку, а не зависание", () => {
    const packed = new Uint8Array(deflateRawSync(text)).slice(0, 40);
    expect(() => inflateRaw(packed)).toThrow();
  });
});

describe("readZip", () => {
  it("читает сжатые и несжатые файлы", async () => {
    const z = readZip(epub());
    expect(z.names).toContain("OEBPS/c1.xhtml");
    expect(new TextDecoder().decode((await z.read("mimetype"))!)).toBe("application/epub+zip");
    expect(new TextDecoder().decode((await z.read("OEBPS/c2.xhtml"))!)).toContain("Вечерний покой");
    expect(await z.read("нет такого")).toBeNull();
  });
  it("не архив — понятная ошибка", () => {
    expect(() => readZip(new TextEncoder().encode("просто текст, не zip").buffer)).toThrow(BookError);
  });
});

describe("htmlToBlocks", () => {
  it("делит на абзацы и заголовки, убирает номера страниц, скрипты и сущности", () => {
    const { title, blocks } = htmlToBlocks(`<html><head><title>Док &amp; Ко</title></head><body><h2>Глава&nbsp;1</h2><p>Первый <b>абзац</b> &laquo;с&raquo; сущностями &mdash; да.<span epub:type="pagebreak">42</span></p><script>alert(1)</script><p>Второй<br/>строка</p></body></html>`);
    expect(title).toBe("Док & Ко");
    expect(blocks).toEqual([
      { level: 2, text: "Глава 1" },
      { level: 0, text: "Первый абзац «с» сущностями — да." },
      { level: 0, text: "Второй" },
      { level: 0, text: "строка" },
    ]);
  });
});

describe("parseEpub и нарезка", () => {
  it("название, автор, главы по заголовкам, навигация и номера страниц не попадают в текст", async () => {
    const book = await parseEpub(epub());
    expect(book.title).toBe("Тестовая & книга");
    expect(book.author).toBe("Иван Петров");
    expect(book.sections.map((s) => s.chapter)).toEqual(["Утро", "Сон", "Вечер"]);
    const all = book.sections.flatMap((s) => s.paragraphs).join(" ");
    expect(all).not.toContain("Глава один");
    expect(all).not.toMatch(/\b17\b/);
  });
  it("отрывки: разумной длины, с номерами и названием главы", async () => {
    const book = await parseEpub(epub());
    const ps = toPassages(book, "b1");
    expect(ps.length >= 3).toBe(true);
    expect(ps.every((p) => p.text.length >= 80 && p.text.length <= 2300)).toBe(true);
    expect(ps[0]).toMatchObject({ id: "b1:0", bookId: "b1", bookTitle: "Тестовая & книга", author: "Иван Петров", chapter: "Утро" });
    expect(new Set(ps.map((p) => p.id)).size).toBe(ps.length);
  });
  it("очень длинный абзац режется по предложениям", () => {
    const long = Array.from({ length: 60 }, (_, i) => `Это предложение номер ${i} длинного абзаца без разрывов.`).join(" ");
    const ps = toPassages({ title: "T", author: "", sections: [{ chapter: "Гл", paragraphs: [long] }] }, "b");
    expect(ps.length).toBeGreaterThan(2);
    expect(ps.every((p) => p.text.length <= 1200)).toBe(true);
  });
  it("защита DRM распознаётся, шифрование одних шрифтов — нет", async () => {
    const drm = `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/><CipherData><CipherReference URI="OEBPS/c1.xhtml"/></CipherData></EncryptedData></encryption>`;
    expect(await codeOf(parseEpub(epub([{ name: "META-INF/encryption.xml", text: drm }])))).toBe("drm");
    const fonts = `<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/><CipherData><CipherReference URI="OEBPS/f.otf"/></CipherData></EncryptedData></encryption>`;
    expect(await codeOf(parseEpub(epub([{ name: "META-INF/encryption.xml", text: fonts }])))).toBe("ok");
  });
  it("не EPUB и пустая книга дают понятные ошибки", async () => {
    expect(await codeOf(parseEpub(new TextEncoder().encode("это не архив").buffer))).toBe("notzip");
    const tiny = zip([
      { name: "META-INF/container.xml", text: CONTAINER },
      { name: "OEBPS/content.opf", text: OPF(["c1"]) },
      { name: "OEBPS/c1.xhtml", text: "<html><body><p>Коротко.</p></body></html>" },
    ]);
    expect(await codeOf(parseEpub(tiny))).toBe("empty");
  });
  it("выборка для портрета автора ограничена по длине и берёт начало", async () => {
    const ps = toPassages(await parseEpub(epub()), "b1");
    const s = voiceSample(ps);
    expect(s.length).toBeLessThanOrEqual(5200);
    expect(s).toContain("Утренний ритуал");
  });
});
