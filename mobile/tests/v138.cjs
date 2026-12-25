// 1.37: книги для Наставника: загрузка EPUB, портрет автора, поиск по книге, цитата в чате, защита DRM, удаление.
const { chromium } = require("playwright");
const { deflateRawSync } = require("node:zlib");
const fs = require("node:fs");

function crc32(b) { let c = 0xffffffff; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; }
function zip(files) {
  const parts = [], central = []; let off = 0;
  for (const f of files) {
    const raw = Buffer.from(f.text, "utf8"), data = f.store ? raw : deflateRawSync(raw), name = Buffer.from(f.name, "utf8");
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(f.store ? 0 : 8, 8); lh.writeUInt32LE(crc32(raw), 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
    parts.push(lh, name, data);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(f.store ? 0 : 8, 10); ch.writeUInt32LE(crc32(raw), 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, name); off += lh.length + name.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
const para = (topic, facts) => facts.map((f) => `<p>${topic}: ${f}</p>`).join("\n");
function makeEpub(extra = []) {
  const ch = [
    ["c1", "Сон и режим", para("Режим сна", ["Поздно ложиться спать значит терять утро, потому что режим сна важнее силы воли.", "Тот, кто ложится вовремя, встаёт без борьбы и не тратит силу воли на подъём.", "Вечерний ритуал помогает уснуть: выключи экран, приготовь вещи на утро и запиши план дня.", "Ложись и вставай в одно и то же время, даже в выходные, и тело перестанет сопротивляться утру."])],
    ["c2", "Деньги и учёт", para("Бюджет", ["Бюджет складывается из доходов и расходов, поэтому ведите учёт каждой траты.", "Откладывайте часть дохода сразу, как только получили деньги, до любых покупок.", "Финансовая подушка равна расходам за три месяца и защищает от случайных потерь работы."])],
    ["c3", "Страх начала", para("Страх", ["Страх неудачи мешает начать, а промедление только растит тревогу.", "Сделай первый маленький шаг, и тревога уменьшится, потому что действие лечит сомнение.", "Не жди вдохновения: вдохновение приходит во время работы, а не перед ней."])],
  ];
  const opf = `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Проверочная книга</dc:title><dc:creator>Пётр Тестов</dc:creator></metadata><manifest>${ch.map(([id]) => `<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine>${ch.map(([id]) => `<itemref idref="${id}"/>`).join("")}</spine></package>`;
  return zip([
    { name: "mimetype", text: "application/epub+zip", store: true },
    { name: "META-INF/container.xml", text: `<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>` },
    { name: "OEBPS/content.opf", text: opf },
    ...ch.map(([id, title, body]) => ({ name: `OEBPS/${id}.xhtml`, text: `<html><head><title>${title}</title></head><body><h1>${title}</h1>${body}</body></html>` })),
    ...extra,
  ]);
}


// Векторы для проверки: оси — сон, деньги, страх, прочее. Слов у запроса «парализует» с отрывком про страх нет вообще.
const vecOf = (t) => {
  const v = new Array(768).fill(0);
  const s = t.toLowerCase();
  if (/парализ|страх|тревог|начат|неудач/.test(s)) v[2] = 1;
  else if (/сон|спать|ложи|режим/.test(s)) v[0] = 1;
  else if (/бюджет|деньг|доход|подушк/.test(s)) v[1] = 1;
  else v[3] = 1;
  return v;
};

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", timezoneId: "Europe/Kyiv" });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("navigator-debug", "1"); localStorage.setItem("navigator-settings", JSON.stringify({ geminiApiKey: "test" })); sessionStorage.setItem("seeded", "1"); } });
  const p = await ctx.newPage(); const errs = []; const mentorPrompts = []; const kinds = { rewrite: 0, voice: 0, docs: 0, docTexts: 0, queries: 0, noTask: 0 }; let embedMode = "ok";
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await ctx.route("**/generativelanguage.googleapis.com/**", async (route) => {
    const url = route.request().url(); const body = route.request().postData() || ""; let text;
    if (url.includes("batchEmbedContents")) {
      if (embedMode === "daily") return route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { message: "Quota exceeded for metric: EmbedContentRequestsPerDay" } }) });
      if (embedMode === "down") return route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
      const j = JSON.parse(body);
      const t0 = j.requests[0].taskType;
      if (t0 === "RETRIEVAL_DOCUMENT") { kinds.docs++; kinds.docTexts += j.requests.length; } else if (t0 === "RETRIEVAL_QUERY") kinds.queries++; else kinds.noTask++;
      const bad = j.requests.some((r) => r.outputDimensionality !== 768 || r.model !== "models/gemini-embedding-001");
      if (bad) return route.fulfill({ status: 400, contentType: "application/json", body: "{}" });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ embeddings: j.requests.map((r) => ({ values: vecOf(r.content.parts[0].text) })) }) });
    }
    if (body.includes("поисковых запроса")) { kinds.rewrite++; text = body.includes("парализует") ? "космос ракета океан\nпланета звезда галактика" : "космос ракета океан"; }
    else if (body.includes("Опиши в 100")) { kinds.voice++; text = "Автор говорит спокойно и прямо, без пафоса. Главные идеи: режим сна; вечерний ритуал; маленький шаг."; }
    else { if (body.includes("Наставник в приложении")) mentorPrompts.push(body); text = "Страх лечится действием [К1]. Сделай малое.\nШАГ: Открыть файл и написать одну строку"; }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) });
  });
  const ok = (n, v) => console.log((v ? "ДА  " : "НЕТ ") + n);
  const U = "http://localhost:8099/";
  await p.goto(U); await p.waitForTimeout(500);
  await p.evaluate(async () => { await window.__api("PUT", "/profile", { onboardingDone: true }); });
  await p.goto(U + "#/mentor/knowledge"); await p.reload(); await p.waitForTimeout(1000);

  // ---- индексация по смыслу ----
  await p.setInputFiles('.mentor-know input[type=file]', { name: "book.epub", mimeType: "application/epub+zip", buffer: makeEpub() });
  await p.waitForSelector(".book-card", { timeout: 10000 });
  await p.waitForFunction(() => /Поиск по смыслу готов/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  ok("индекс по смыслу построен, это видно на странице", (await p.innerText("body")).includes("Поиск по смыслу готов"));
  ok("отрывки отправлены как документы (RETRIEVAL_DOCUMENT)", kinds.docs >= 1 && kinds.docTexts >= 3 && kinds.noTask === 0);
  await p.screenshot({ path: "/tmp/w/shots/v138-know.png", fullPage: true });

  // ---- вопрос без общих слов с книгой ----
  await p.goto(U + "#/mentor"); await p.waitForTimeout(800);
  await p.fill(".mentor-input input", "Меня парализует"); await p.keyboard.press("Enter");
  await p.waitForSelector(".mm-book", { timeout: 12000 }).catch(() => {}); await p.waitForTimeout(500);
  const bk = (await p.locator(".mm-book").count()) ? await p.locator(".mm-book").first().innerText() : "";
  ok("нашли место про страх, хотя слов у запроса и главы нет общих", bk.includes("Страх начала"));
  ok("запрос ушёл как RETRIEVAL_QUERY", kinds.queries >= 1);
  const mp = mentorPrompts[0] || "";
  ok("в запросе наставнику место про страх, без сна и денег", mp.includes("Страх неудачи") && !mp.includes("Откладывайте часть дохода") && !mp.includes("Вечерний ритуал помогает"));

  // ---- мудрец пишет ----
  await p.waitForTimeout(100);
  const stateOf = () => p.locator(".mentor-avatar canvas").getAttribute("data-state");
  let sawWrite = false, sawSub = false;
  for (let i = 0; i < 40 && !sawWrite; i++) { if ((await stateOf()) === "write") { sawWrite = true; sawSub = (await p.locator(".mentor-who p").innerText()).includes("записывает шаг"); } else await p.waitForTimeout(150); }
  ok("после ответа с шагом мудрец «пишет кистью»", sawWrite);
  ok("в шапке подпись «записывает шаг…»", sawSub);
  await p.waitForTimeout(2800);
  ok("потом снова сидит спокойно", (await stateOf()) === "meditate");
  await p.getByRole("button", { name: "В задачи" }).click();
  let again = false;
  for (let i = 0; i < 10 && !again; i++) { again = (await stateOf()) === "write"; if (!again) await p.waitForTimeout(100); }
  ok("при «В задачи» мудрец снова пишет", again);
  await p.waitForTimeout(2200);
  ok("и успокаивается", (await stateOf()) === "meditate");

  // ---- резервная копия ----
  const exp = await p.evaluate(async () => { const r = await window.__api("GET", "/account/export"); return new TextDecoder().decode(r.body); });
  const data = JSON.parse(exp);
  ok("в файле копии есть раздел с книгой", Array.isArray(data.books) && data.books.length === 1 && data.books[0].title === "Проверочная книга");
  ok("в копии тексты отрывков и готовый смысловой разбор", data.books[0].passages.length >= 3 && data.books[0].vectors.length === data.books[0].passages.length && data.books[0].vectors.every((x) => x.length > 500));
  ok("в копии портрет автора", data.books[0].voice.includes("Автор говорит спокойно"));
  ok("копия не раздулась: меньше 100 КБ", exp.length < 100000);

  await p.goto(U + "#/mentor/knowledge"); await p.waitForTimeout(800);
  await p.getByRole("button", { name: /Убрать книгу/ }).click(); await p.waitForTimeout(150); await p.getByRole("button", { name: /Убрать книгу/ }).click(); await p.waitForTimeout(800);
  ok("книгу убрали", await p.locator(".book-card").count() === 0);
  const docsBefore = kinds.docTexts;
  const res = await p.evaluate(async (d) => JSON.stringify((await window.__api("POST", "/account/restore", d)).body), data);
  ok("восстановление сообщает про книгу", JSON.parse(res).summary.books === 1);
  await p.reload(); await p.waitForTimeout(1500);
  ok("книга вернулась на полку", await p.locator(".book-card").count() === 1);
  const card = await p.locator(".book-card").first().innerText();
  ok("вернулись название, автор, портрет", card.includes("Проверочная книга") && card.includes("Пётр Тестов") && card.includes("Автор говорит спокойно"));
  await p.waitForFunction(() => /Поиск по смыслу готов/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  ok("разбор по смыслу вернулся из копии, ИИ повторно не тратился", (await p.innerText("body")).includes("Поиск по смыслу готов") && kinds.docTexts === docsBefore);
  const res2 = await p.evaluate(async (d) => JSON.stringify((await window.__api("POST", "/account/restore", d)).body), data);
  await p.reload(); await p.waitForTimeout(1000);
  ok("второе восстановление не дублирует книгу", (JSON.parse(res2).summary.books ?? 0) === 0 && await p.locator(".book-card").count() === 1);
  const old = JSON.parse(exp); delete old.books;
  const res3 = await p.evaluate(async (d) => JSON.stringify((await window.__api("POST", "/account/restore", d)).body), old);
  ok("старый файл без книг восстанавливается без ошибок", !JSON.parse(res3).error);
  const junk = JSON.parse(exp); junk.books = [null, 5, { title: "", passages: [] }, { title: "Х", passages: "нет" }];
  const res4 = await p.evaluate(async (d) => JSON.stringify((await window.__api("POST", "/account/restore", d)).body), junk);
  await p.reload(); await p.waitForTimeout(800);
  ok("испорченный раздел книг игнорируется", await p.locator(".book-card").count() === 1 && !JSON.parse(res4).error);

  // ---- лимит и сбои ----
  embedMode = "daily";
  await p.goto(U + "#/mentor/knowledge"); await p.waitForTimeout(500);
  await p.getByRole("button", { name: /Убрать книгу/ }).click(); await p.waitForTimeout(150); await p.getByRole("button", { name: /Убрать книгу/ }).click(); await p.waitForTimeout(500);
  await p.setInputFiles('.mentor-know input[type=file]', { name: "book.epub", mimeType: "application/epub+zip", buffer: makeEpub() });
  await p.waitForSelector(".book-card", { timeout: 10000 }); await p.waitForTimeout(1500);
  const t = await p.innerText("body");
  ok("дневной лимит: честно сказано «продолжу завтра»", t.includes("продолжу завтра") && !t.includes("Поиск по смыслу готов"));
  ok("при лимите книга работает по словам", t.includes("Пока ищу по словам"));
  embedMode = "down";
  await p.getByRole("button", { name: "Продолжить сейчас" }).click(); await p.waitForTimeout(1500);
  ok("нет связи: сказано, что попробует позже", (await p.innerText("body")).includes("попробую позже"));
  embedMode = "ok";
  await p.getByRole("button", { name: "Продолжить сейчас" }).click();
  await p.waitForFunction(() => /Поиск по смыслу готов/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  ok("кнопка «Продолжить сейчас» достраивает индекс", (await p.innerText("body")).includes("Поиск по смыслу готов"));

  // ---- без ключа Gemini ----
  await p.evaluate(() => localStorage.setItem("navigator-settings", JSON.stringify({})));
  await p.reload(); await p.waitForTimeout(1200);
  ok("без ключа: сказано, что поиск по словам", (await p.innerText("body")).includes("включится, когда в Настройках появится ключ Gemini"));
  console.log("ОШИБКИ:", JSON.stringify(errs));
  await b.close();
})();
