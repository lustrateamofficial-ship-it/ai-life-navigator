const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => localStorage.setItem("navigator-debug", "1"));
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  const txt = async () => (await p.innerText("body")).replace(/\n+/g, " | ");
  await p.goto("http://localhost:8099/"); await p.waitForTimeout(600);
  await p.evaluate(() => window.__api("PUT", "/profile", { onboardingDone: true }));
  await p.goto("http://localhost:8099/#/plans?tab=tasks"); await p.reload(); await p.waitForTimeout(800);
  const ok = async (n, v) => console.log((v ? "ДА  " : "НЕТ ") + n);
  // срок выбирается одной кнопкой «Когда»
  await p.getByLabel("Новая задача").fill("Сдать отчёт");
  ok("по умолчанию срок «Сегодня»", (await p.getByRole("button", { name: "Выбрать срок" }).innerText()).includes("Сегодня"));
  await p.getByRole("button", { name: "Выбрать срок" }).click(); await p.waitForTimeout(300);
  await p.getByRole("button", { name: "Завтра", exact: true }).click(); await p.getByRole("button", { name: "Готово" }).click(); await p.waitForTimeout(200);
  ok("кнопка показывает выбранное «Завтра»", (await p.getByRole("button", { name: "Выбрать срок" }).innerText()).includes("Завтра"));
  await p.getByRole("button", { name: "Добавить" }).click(); await p.waitForTimeout(700);
  ok("после добавления открылся список «Скоро»", (await p.getByRole("button", { name: /^Скоро/ }).getAttribute("aria-pressed")) === "true");
  ok("в «Скоро» под заголовком «Завтра»", (await txt()).includes("Сдать отчёт") && /ЗАВТРА|Завтра/i.test(await txt()));
  await p.getByRole("button", { name: /^Сегодня/ }).click(); await p.waitForTimeout(300);
  ok("в «Сегодня» её нет", !(await txt()).includes("Сдать отчёт"));
  ok("после добавления срок сбросился на «Сегодня»", (await p.getByRole("button", { name: "Выбрать срок" }).innerText()).includes("Сегодня"));
  // слова в тексте
  await p.getByLabel("Новая задача").fill("Позвонить маме завтра в 18:00");
  ok("срок распознан из текста", (await p.getByRole("button", { name: "Выбрать срок" }).innerText()).includes("Завтра · 18:00"));
  await p.getByRole("button", { name: "Добавить" }).click(); await p.waitForTimeout(700);
  const t = await p.evaluate(async () => (await window.__api("GET", "/tasks?range=all")).body.find((x) => x.title === "Позвонить маме"));
  ok("название очищено от слов о сроке, напоминание поставлено", !!t && !!t.remindAt && new Date(t.remindAt).getHours() === 18);
  // «когда-нибудь»
  await p.getByLabel("Новая задача").fill("Выучить гитару когда-нибудь"); await p.getByRole("button", { name: "Добавить" }).click(); await p.waitForTimeout(700);
  ok("«когда-нибудь» открывает свой список", (await p.getByRole("button", { name: /^Когда-нибудь/ }).getAttribute("aria-pressed")) === "true" && (await txt()).includes("Выучить гитару"));
  await p.getByRole("button", { name: /^Сегодня/ }).click(); await p.waitForTimeout(300);
  ok("и в «Сегодня» её нет", !(await txt()).includes("Выучить гитару"));
  const today = await p.evaluate(async () => (await window.__api("GET", "/tasks?range=today")).body.map((x) => x.title));
  ok("сервер тоже не считает её задачей на сегодня: " + today.join(","), !today.includes("Выучить гитару"));
  console.log("ERRORS", errs);
  await b.close();
})();
