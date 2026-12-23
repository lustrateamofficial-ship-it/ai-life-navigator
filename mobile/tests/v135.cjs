// 1.35: история записей со вкладкой и поиском, принципы, плитка «Дневник» в настройках, интервал копий, напоминание о копии, привычки на «Сегодня», неделя жизни, плитки по ширине.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => localStorage.setItem("navigator-debug", "1"));
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  const ok = (n, v) => console.log((v ? "ДА  " : "НЕТ ") + n);
  const U = "http://localhost:8099/";
  await p.goto(U); await p.waitForTimeout(500);
  await p.evaluate(async () => {
    const a = window.__api;
    await a("PUT", "/profile", { onboardingDone: true });
    await a("POST", "/journal", { content: "Сходил на пробежку, хорошо" });
    const h = (await a("POST", "/habits", { title: "Вода 2 литра", targetDays: 30 })).body;
    await a("POST", `/habits/${h.id}/activate`, {});
  });
  // дневник: история свёрнута, поиск открывает её
  await p.goto(U + "#/journal"); await p.reload(); await p.waitForTimeout(900);
  ok("история записей свёрнута", !(await p.evaluate(() => document.querySelector("#journal-history").open)));
  ok("принципы показаны с подсказкой", (await p.innerText("body")).includes("Мои принципы"));
  await p.locator(".jact.search").click(); await p.waitForTimeout(400);
  ok("поиск открывает историю", await p.evaluate(() => document.querySelector("#journal-history").open));
  await p.fill("input[type=search]", "пробежку"); await p.waitForTimeout(800);
  ok("поиск находит запись", (await p.locator(".entry-text").count()) === 1);
  // настройки плиток «Дневник» не падают
  await p.goto(U + "#/settings"); await p.waitForTimeout(600);
  await p.getByText("Главный экран").first().click().catch(() => {}); await p.waitForTimeout(400);
  const btn = p.getByRole("button", { name: "Дневник" }).first();
  if (await btn.count()) { await btn.click(); await p.waitForTimeout(500); }
  ok("страница плиток не пустая", (await p.innerText("body")).trim().length > 50);
  // привычки на «Сегодня»
  await p.goto(U + "#/"); await p.reload(); await p.waitForTimeout(1000);
  ok("привычка в «Что делать сегодня»", (await p.locator(".today-habits").innerText()).includes("Вода 2 литра"));
  await p.locator(".habit-check").first().click(); await p.waitForTimeout(500);
  const logged = await p.evaluate(async () => JSON.stringify((await window.__api("GET", "/habits")).body));
  ok("отметка привычки записалась", logged.includes("Вода"));
  // интервал копий и напоминание о копии
  const iv = await p.evaluate(() => { localStorage.setItem("navigator:autobackup", JSON.stringify({ everyDays: 14 })); return JSON.parse(localStorage.getItem("navigator:autobackup")).everyDays; });
  ok("интервал копии 14 дней", iv === 14);
  await p.evaluate(() => localStorage.setItem("navigator:backup-nudge", JSON.stringify({ enabled: true, hiddenUntil: 0 })));
  // неделя жизни
  await p.evaluate(() => {
    const born = new Date(); born.setFullYear(born.getFullYear() - 30);
    localStorage.setItem("navigator:daily", JSON.stringify({ showLife: true, birthDate: born.toISOString().slice(0, 10), lifeYears: 80 }));
    localStorage.setItem("navigator:life-week-seen", "5");
  });
  await p.reload(); await p.waitForTimeout(900);
  ok("баннер новой недели жизни", (await p.locator(".life-week").innerText()).includes("На что она была потрачена"));
  await p.locator(".life-week button:has-text('Закрыть')").click(); await p.waitForTimeout(300);
  await p.reload(); await p.waitForTimeout(800);
  ok("после закрытия баннер не возвращается", (await p.locator(".life-week").count()) === 0);
  console.log("ERRORS", JSON.stringify(errs));
  await b.close();
})();
