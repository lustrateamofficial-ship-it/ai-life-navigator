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

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", timezoneId: "Europe/Kyiv" });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("navigator-debug", "1"); localStorage.setItem("navigator-settings", JSON.stringify({ geminiApiKey: "test" })); sessionStorage.setItem("seeded", "1"); } });
  const p = await ctx.newPage(); const errs = []; const mentorPrompts = []; const kinds = { rewrite: 0, voice: 0 };
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await ctx.route("**/generativelanguage.googleapis.com/**", async (route) => {
    const body = route.request().postData() || ""; let text;
    if (body.includes("поисковых запроса")) { kinds.rewrite++; text = body.includes("космос") ? "космос ракета океан\nпланета звезда галактика" : "вечерний ритуал сон режим\nпоздно ложиться утро подъём"; }
    else if (body.includes("Опиши в 100")) { kinds.voice++; text = "Автор говорит спокойно и прямо, без пафоса. Главные идеи: режим сна; вечерний ритуал; маленький шаг."; }
    else { if (body.includes("Наставник в приложении")) mentorPrompts.push(body); text = body.includes("космос") ? "Об этом в твоих книгах ничего нет, скажу своими словами." : "Режим сна важнее силы воли [К1]. Начни с вечера."; }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) });
  });
  const ok = (n, v) => console.log((v ? "ДА  " : "НЕТ ") + n);
  const U = "http://localhost:8099/";
  await p.goto(U); await p.waitForTimeout(500);
  await p.evaluate(async () => { await window.__api("PUT", "/profile", { onboardingDone: true }); });

  // загрузка книги
  await p.goto(U + "#/mentor/knowledge"); await p.reload(); await p.waitForTimeout(1000);
  ok("пока книг нет", (await p.innerText("body")).includes("Пока пусто"));
  await p.setInputFiles('.mentor-know input[type=file]', { name: "book.epub", mimeType: "application/epub+zip", buffer: makeEpub() });
  await p.waitForSelector(".book-card", { timeout: 10000 }); await p.waitForTimeout(800);
  const card = await p.locator(".book-card").first().innerText();
  ok("карточка: название и автор", card.includes("Проверочная книга") && card.includes("Пётр Тестов"));
  ok("в книге 3 раздела", card.includes("3 раздела"));
  ok("портрет автора составлен ИИ", card.includes("Автор говорит спокойно") && kinds.voice === 1);
  await p.screenshot({ path: "/tmp/w/shots/v137-know.png", fullPage: true });

  // повтор и плохие файлы
  await p.setInputFiles('.mentor-know input[type=file]', { name: "book.epub", mimeType: "application/epub+zip", buffer: makeEpub() }); await p.waitForTimeout(1200);
  ok("та же книга второй раз не добавляется", (await p.locator('[role=alert]').innerText()).includes("уже загружена") && await p.locator(".book-card").count() === 1);
  await p.setInputFiles('.mentor-know input[type=file]', { name: "x.epub", mimeType: "application/epub+zip", buffer: Buffer.from("это просто текст") }); await p.waitForTimeout(800);
  ok("не EPUB: понятная ошибка", (await p.locator('[role=alert]').innerText()).includes("не книга EPUB"));
  const drm = `<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/><CipherData><CipherReference URI="OEBPS/c1.xhtml"/></CipherData></EncryptedData></encryption>`;
  const drmBook = makeEpub([{ name: "META-INF/encryption.xml", text: drm }]);
  await p.setInputFiles('.mentor-know input[type=file]', { name: "drm.epub", mimeType: "application/epub+zip", buffer: drmBook }); await p.waitForTimeout(800);
  ok("DRM: объясняет, что не откроет", (await p.locator('[role=alert]').innerText()).includes("защищена от копирования"));

  // книга пережила перезагрузку
  await p.reload(); await p.waitForTimeout(1200);
  ok("книга на месте после перезагрузки", await p.locator(".book-card").count() === 1);

  // разговор: нужное место найдено и показано
  await p.goto(U + "#/mentor"); await p.waitForTimeout(800);
  await p.fill(".mentor-input input", "Не могу встать по утрам, потому что ложусь слишком поздно"); await p.keyboard.press("Enter");
  await p.waitForSelector(".mm-book", { timeout: 12000 }); await p.waitForTimeout(500);
  const bk = await p.locator(".mm-book").first().innerText();
  ok("цитата: автор, книга, глава", bk.includes("Пётр Тестов") && bk.includes("«Проверочная книга»") && bk.includes("Сон и режим"));
  ok("цитата — это место про сон", bk.includes("режим сна") || bk.includes("Поздно ложиться"));
  ok("цитата короткая: не весь отрывок", bk.length < 420);
  ok("метка [К1] убрана из текста", !(await p.locator(".mm.ai").last().innerText()).includes("К1"));
  const mp = mentorPrompts[0] || "";
  ok("в запросе голос автора и найденное место", mp.includes("Автор говорит спокойно") && mp.includes("[К1] «Проверочная книга», Сон и режим"));
  ok("в запросе нет главы про деньги", !mp.includes("Откладывайте часть дохода"));
  ok("был запрос на переписывание ситуации", kinds.rewrite === 1);
  await p.screenshot({ path: "/tmp/w/shots/v137-chat.png" });

  // вопрос не по книге: ссылок нет, наставник знает, что ничего не нашлось
  await p.waitForTimeout(2500);
  await p.locator(".mentor-pencil").click(); await p.getByRole("button", { name: /Начать новый разговор/ }).click(); await p.getByRole("button", { name: /Точно начать заново/ }).click(); await p.waitForTimeout(500);
  await p.fill(".mentor-input input", "Расскажи про космос, ракету и океан"); await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelectorAll(".mm.ai").length >= 1 && !document.querySelector(".mm-think"), null, { timeout: 12000 }); await p.waitForTimeout(2500);
  ok("не по теме: нет карточки книги во втором ответе", await p.locator(".mm.ai").last().locator(".mm-book").count() === 0);
  ok("не по теме: наставнику сказано, что ничего не нашлось", mentorPrompts[1].includes("подходящих мест не нашлось"));

  // удаление
  await p.goto(U + "#/mentor/knowledge"); await p.waitForTimeout(800);
  await p.getByRole("button", { name: /Убрать книгу/ }).click(); await p.waitForTimeout(200);
  ok("убрать: сначала подтверждение", (await p.locator(".book-card .mm-step-btn.ghost").last().innerText()) === "Точно убрать?");
  await p.getByRole("button", { name: /Убрать книгу/ }).click(); await p.waitForTimeout(800);
  ok("книга убрана", await p.locator(".book-card").count() === 0);
  await p.goto(U + "#/mentor"); await p.waitForTimeout(600);
  await p.evaluate(() => localStorage.removeItem("navigator:mentor-usage"));
  await p.locator(".mentor-pencil").click(); await p.getByRole("button", { name: /Начать новый разговор/ }).click(); await p.getByRole("button", { name: /Точно начать заново/ }).click(); await p.waitForTimeout(500);
  const k0 = kinds.rewrite;
  await p.fill(".mentor-input input", "Просто привет"); await p.keyboard.press("Enter"); await p.waitForSelector(".mm.ai:not(.mm-think)", { timeout: 12000 }); await p.waitForTimeout(500);
  ok("без книг: инструкция «книги не загружены» и без поиска", mentorPrompts[2].includes("Книги пока не загружены") && kinds.rewrite === k0);
  console.log("ОШИБКИ:", JSON.stringify(errs));
  await b.close();
})();
