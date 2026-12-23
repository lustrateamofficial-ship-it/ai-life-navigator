// Чтение чужих книг EPUB прямо на телефоне: распаковка, текст, главы, нарезка на отрывки.
// Без внешних библиотек и без DOM, поэтому работает одинаково в приложении и в тестах.
// (Файл epub.ts рядом делает обратное: собирает книгу из дневника.)
import type { Passage } from "../../backend/src/services/ai/bookSearch";

export class BookError extends Error {
  constructor(public code: "notzip" | "notepub" | "drm" | "empty" | "toobig", message: string) {
    super(message);
  }
}

export const MAX_BOOK_BYTES = 60 * 1024 * 1024;

// ---------- распаковка (inflate по мотивам puff.c) ----------

interface Huff {
  count: Uint16Array;
  symbol: Uint16Array;
}
function huff(lengths: ArrayLike<number>, from: number, n: number): Huff {
  const h: Huff = { count: new Uint16Array(16), symbol: new Uint16Array(n) };
  for (let i = 0; i < n; i++) h.count[lengths[from + i]!]!++;
  const offs = new Uint16Array(16);
  for (let l = 1; l < 15; l++) offs[l + 1] = offs[l]! + h.count[l]!;
  for (let i = 0; i < n; i++) {
    const l = lengths[from + i]!;
    if (l) h.symbol[offs[l]!++] = i;
  }
  return h;
}
const LENS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTS = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

let FIXED: { lit: Huff; dist: Huff } | null = null;
function fixed() {
  if (!FIXED) {
    const l = new Uint8Array(288);
    for (let i = 0; i < 144; i++) l[i] = 8;
    for (let i = 144; i < 256; i++) l[i] = 9;
    for (let i = 256; i < 280; i++) l[i] = 7;
    for (let i = 280; i < 288; i++) l[i] = 8;
    FIXED = { lit: huff(l, 0, 288), dist: huff(new Uint8Array(30).fill(5), 0, 30) };
  }
  return FIXED;
}

export function inflateRaw(src: Uint8Array, sizeHint = 0): Uint8Array {
  let pos = 0;
  let bitBuf = 0;
  let bitCnt = 0;
  let out = new Uint8Array(Math.max(sizeHint, src.length * 3, 1024));
  let o = 0;
  const bits = (need: number): number => {
    let v = bitBuf;
    while (bitCnt < need) {
      if (pos >= src.length) throw new Error("inflate: обрыв данных");
      v |= src[pos++]! << bitCnt;
      bitCnt += 8;
    }
    bitBuf = v >>> need;
    bitCnt -= need;
    return v & ((1 << need) - 1);
  };
  const decode = (h: Huff): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= 15; len++) {
      code |= bits(1);
      const count = h.count[len]!;
      if (code - count < first) return h.symbol[index + (code - first)]!;
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    throw new Error("inflate: плохой код");
  };
  const room = (n: number) => {
    if (o + n <= out.length) return;
    const bigger = new Uint8Array(Math.max(out.length * 2, o + n));
    bigger.set(out.subarray(0, o));
    out = bigger;
  };
  const codes = (lit: Huff, dist: Huff) => {
    for (;;) {
      let sym = decode(lit);
      if (sym < 256) {
        room(1);
        out[o++] = sym;
      } else if (sym === 256) {
        return;
      } else {
        sym -= 257;
        if (sym >= 29) throw new Error("inflate: плохая длина");
        const len = LENS[sym]! + bits(LEXT[sym]!);
        const ds = decode(dist);
        if (ds >= 30) throw new Error("inflate: плохое расстояние");
        const d = DISTS[ds]! + bits(DEXT[ds]!);
        if (d > o) throw new Error("inflate: расстояние за началом");
        room(len);
        for (let i = 0; i < len; i++) {
          out[o] = out[o - d]!;
          o++;
        }
      }
    }
  };
  let last = 0;
  while (!last) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0;
      bitCnt = 0;
      if (pos + 4 > src.length) throw new Error("inflate: обрыв данных");
      const len = src[pos]! | (src[pos + 1]! << 8);
      pos += 4;
      if (pos + len > src.length) throw new Error("inflate: обрыв данных");
      room(len);
      out.set(src.subarray(pos, pos + len), o);
      o += len;
      pos += len;
    } else if (type === 1) {
      const f = fixed();
      codes(f.lit, f.dist);
    } else if (type === 2) {
      const nlen = bits(5) + 257;
      const ndist = bits(5) + 1;
      const ncode = bits(4) + 4;
      const lengths = new Uint8Array(320);
      for (let i = 0; i < ncode; i++) lengths[ORDER[i]!] = bits(3);
      const lc = huff(lengths, 0, 19);
      let idx = 0;
      const all = new Uint8Array(320);
      while (idx < nlen + ndist) {
        const sym = decode(lc);
        if (sym < 16) all[idx++] = sym;
        else {
          let len = 0;
          let rep: number;
          if (sym === 16) {
            if (idx === 0) throw new Error("inflate: нет предыдущей длины");
            len = all[idx - 1]!;
            rep = 3 + bits(2);
          } else if (sym === 17) rep = 3 + bits(3);
          else rep = 11 + bits(7);
          if (idx + rep > nlen + ndist) throw new Error("inflate: слишком много длин");
          while (rep--) all[idx++] = len;
        }
      }
      codes(huff(all, 0, nlen), huff(all, nlen, ndist));
    } else throw new Error("inflate: плохой блок");
  }
  return out.slice(0, o);
}

async function inflate(data: Uint8Array, size: number): Promise<Uint8Array> {
  if (typeof DecompressionStream !== "undefined") {
    try {
      const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      /* старый движок не знает deflate-raw: распакуем сами */
    }
  }
  return inflateRaw(data, size);
}

// ---------- zip ----------

export interface ZipFiles {
  names: string[];
  read(name: string): Promise<Uint8Array | null>;
}

export function readZip(buf: ArrayBuffer): ZipFiles {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new BookError("notzip", "Это не книга EPUB: файл не похож на архив.");
  const total = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const td = new TextDecoder("utf-8");
  const entries = new Map<string, { method: number; csize: number; usize: number; off: number }>();
  for (let i = 0; i < total; i++) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) throw new BookError("notzip", "Файл книги повреждён.");
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true);
    const xlen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nlen));
    entries.set(name, { method, csize, usize, off });
    p += 46 + nlen + xlen + clen;
  }
  return {
    names: [...entries.keys()],
    async read(name) {
      const e = entries.get(name);
      if (!e) return null;
      if (dv.getUint32(e.off, true) !== 0x04034b50) throw new BookError("notzip", "Файл книги повреждён.");
      const start = e.off + 30 + dv.getUint16(e.off + 26, true) + dv.getUint16(e.off + 28, true);
      const raw = u8.subarray(start, start + e.csize);
      if (e.method === 0) return raw;
      if (e.method === 8) return inflate(raw, e.usize);
      throw new BookError("notepub", "Книга сжата способом, который приложение не понимает.");
    },
  };
}

// ---------- текст из xhtml ----------

const NAMED: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", laquo: "«", raquo: "»", mdash: "—", ndash: "–", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·", shy: "", copy: "©", deg: "°", times: "×", eacute: "é" };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

export interface Block {
  level: number; // 0 — абзац, 1–4 — заголовок
  text: string;
}

const BLOCK_TAGS = new Set(["p", "div", "li", "br", "blockquote", "section", "article", "aside", "tr", "ul", "ol", "table", "pre", "figure", "figcaption", "dd", "dt", "dl", "header", "footer", "hr", "h5", "h6"]);

export function htmlToBlocks(html: string): { title: string; blocks: Block[] } {
  const title = decodeEntities((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
  let body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  body = body
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|svg|nav)\b[\s\S]*?<\/\1>/gi, "")
    // номера страниц бумажного издания, которые вставлены в текст
    .replace(/<(span|div|a)\b[^>]*(?:epub:type|role)="[^"]*pagebreak[^"]*"[^>]*>[\s\S]*?<\/\1>/gi, "");
  const blocks: Block[] = [];
  let buf = "";
  let level = 0;
  const flush = () => {
    const t = decodeEntities(buf).replace(/[ \t\r\n\u00a0\u2009]+/g, " ").trim();
    if (t) blocks.push({ level, text: t });
    buf = "";
  };
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9:]*)\b[^>]*?(\/?)>/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    buf += body.slice(last, m.index);
    last = re.lastIndex;
    const closing = m[1] === "/";
    const tag = m[2]!.toLowerCase();
    const h = /^h([1-4])$/.exec(tag);
    if (h) {
      flush();
      level = closing ? 0 : Number(h[1]);
    } else if (BLOCK_TAGS.has(tag)) {
      flush();
    }
  }
  buf += body.slice(last);
  flush();
  return { title, blocks };
}

// ---------- сама книга ----------

export interface ParsedBook {
  title: string;
  author: string;
  sections: Array<{ chapter: string; paragraphs: string[] }>;
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? (m[2] ?? m[3] ?? "") : null;
}

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i + 1);
}

function resolvePath(base: string, href: string): string {
  let h = href.split("#")[0]!.split("?")[0]!;
  try {
    h = decodeURIComponent(h);
  } catch {
    /* оставляем как есть */
  }
  const parts = (base + h).split("/");
  const out: string[] = [];
  for (const x of parts) {
    if (x === "..") out.pop();
    else if (x && x !== ".") out.push(x);
  }
  return out.join("/");
}

const FONT_ALGOS = ["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"];

export async function parseEpub(buf: ArrayBuffer): Promise<ParsedBook> {
  if (buf.byteLength > MAX_BOOK_BYTES) throw new BookError("toobig", "Файл слишком большой: больше 60 МБ.");
  const zip = readZip(buf);
  const td = new TextDecoder("utf-8");
  const text = async (name: string) => {
    const b = await zip.read(name);
    return b ? td.decode(b) : null;
  };
  const container = await text("META-INF/container.xml");
  if (!container) throw new BookError("notepub", "Это не книга EPUB: нет описания книги.");
  const opfPath = /full-path\s*=\s*["']([^"']+)["']/i.exec(container)?.[1];
  if (!opfPath) throw new BookError("notepub", "Это не книга EPUB: не найден главный файл.");
  const enc = await text("META-INF/encryption.xml");
  if (enc) {
    const algos = [...enc.matchAll(/Algorithm\s*=\s*["']([^"']+)["']/gi)].map((x) => x[1]!);
    // Шифруются только шрифты — это нормально. Всё остальное (Adobe, Apple, Kobo) — защита от копирования.
    if (algos.some((a) => !FONT_ALGOS.includes(a))) {
      throw new BookError("drm", "Книга защищена от копирования (DRM). Такую приложение открыть не может. Нужна версия без защиты.");
    }
  }
  const opf = await text(opfPath);
  if (!opf) throw new BookError("notepub", "Это не книга EPUB: пустое описание.");
  const base = dirOf(opfPath);

  const meta = (name: string) => {
    const m = new RegExp(`<dc:${name}\\b[^>]*>([\\s\\S]*?)</dc:${name}>`, "i").exec(opf);
    return m ? decodeEntities(m[1]!.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim() : "";
  };
  const creators = [...opf.matchAll(/<dc:creator\b[^>]*>([\s\S]*?)<\/dc:creator>/gi)].map((x) => decodeEntities(x[1]!.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim()).filter(Boolean);
  const title = meta("title") || "Без названия";
  const author = creators.slice(0, 2).join(", ");

  const manifest = new Map<string, { href: string; props: string; type: string }>();
  for (const m of opf.matchAll(/<item\b[^>]*>/gi)) {
    const id = attr(m[0], "id");
    const href = attr(m[0], "href");
    if (id && href) manifest.set(id, { href, props: attr(m[0], "properties") ?? "", type: attr(m[0], "media-type") ?? "" });
  }
  const spine = [...opf.matchAll(/<itemref\b[^>]*>/gi)].map((m) => attr(m[0], "idref")).filter((x): x is string => Boolean(x));
  if (!spine.length) throw new BookError("notepub", "В книге нет глав.");

  const sections: ParsedBook["sections"] = [];
  let top = "";
  let sub = "";
  const label = () => (sub && top ? `${top} · ${sub}` : sub || top || "Книга").slice(0, 100);
  let curParas: string[] = [];
  let curLabel = "";
  const closeSection = () => {
    if (curParas.length) sections.push({ chapter: curLabel, paragraphs: curParas });
    curParas = [];
    curLabel = "";
  };
  let chars = 0;
  for (const id of spine) {
    const it = manifest.get(id);
    if (!it || /\bnav\b/.test(it.props)) continue;
    if (it.type && !/x?html|xml/i.test(it.type)) continue;
    const bytes = await zip.read(resolvePath(base, it.href));
    if (!bytes) continue;
    const { title: docTitle, blocks } = htmlToBlocks(td.decode(bytes));
    closeSection();
    // файл без собственных заголовков называется по <title>, если тот что-то говорит
    if (!blocks.slice(0, 3).some((b) => b.level >= 1) && docTitle && docTitle !== title) {
      top = docTitle.slice(0, 80);
      sub = "";
    }
    for (const b of blocks) {
      if (b.level >= 1) {
        // заголовки первого и второго уровня начинают новую главу, третьего и четвёртого — раздел внутри неё
        if (b.level <= 2) {
          top = b.text.slice(0, 80);
          sub = "";
        } else sub = b.text.slice(0, 80);
        closeSection();
        continue;
      }
      if (!curLabel) curLabel = label();
      curParas.push(b.text);
      chars += b.text.length;
    }
  }
  closeSection();
  if (chars < 500) {
    // текст есть в файле, но он нечитаемый: так выглядит книга, зашифрованная без пометки
    throw new BookError("empty", "Не удалось прочитать текст книги. Возможно, она защищена от копирования или состоит из картинок.");
  }
  return { title, author, sections };
}

// ---------- нарезка на отрывки ----------

const MIN = 350;
const TARGET = 1000;
const MAX_PARA = 1200;

function splitLong(p: string): string[] {
  if (p.length <= MAX_PARA) return [p];
  const sentences = p.split(/(?<=[.!?…»”"])\s+/);
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (cur && cur.length + s.length + 1 > 900) {
      out.push(cur);
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) out.push(cur);
  // предложение длиннее лимита (бывает в стихах и списках) режем по длине
  return out.flatMap((x) => (x.length > MAX_PARA ? x.match(/[\s\S]{1,900}/g)! : [x]));
}

export function toPassages(book: ParsedBook, bookId: string): Passage[] {
  const res: Passage[] = [];
  let idx = 0;
  for (const sec of book.sections) {
    let cur = "";
    const push = () => {
      const t = cur.trim();
      if (t.length >= 80) res.push({ id: `${bookId}:${idx++}`, bookId, bookTitle: book.title, author: book.author, chapter: sec.chapter, idx, text: t });
      cur = "";
    };
    for (const para of sec.paragraphs.flatMap(splitLong)) {
      if (cur && cur.length >= MIN && cur.length + para.length > TARGET) push();
      cur = cur ? `${cur}\n${para}` : para;
    }
    push();
  }
  return res;
}

// Выборка для портрета автора: начало и места по всей книге, около 5000 знаков.
export function voiceSample(passages: Passage[], maxChars = 5000): string {
  if (!passages.length) return "";
  const picks = new Set<number>([0, 1]);
  const steps = 6;
  for (let i = 1; i <= steps; i++) picks.add(Math.floor((passages.length * i) / (steps + 1)));
  const out: string[] = [];
  let used = 0;
  for (const i of [...picks].sort((a, b) => a - b)) {
    const t = passages[i]?.text.slice(0, 800);
    if (!t) continue;
    if (used + t.length > maxChars) break;
    out.push(t);
    used += t.length;
  }
  return out.join("\n…\n");
}
