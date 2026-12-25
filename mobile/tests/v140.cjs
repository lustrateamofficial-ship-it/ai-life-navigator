// 1.40.0: «+» справа в панели, расписание недели (текст → ИИ → день, совет, копирование, напоминания, копия данных).
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", timezoneId: "Europe/Kyiv" });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("navigator-debug", "1"); localStorage.setItem("navigator-settings", JSON.stringify({ geminiApiKey: "test" })); sessionStorage.setItem("seeded", "1"); } });
  const ok = (n, v) => console.log((v ? "ДА  " : "НЕТ ") + n);
  const errs = []; const kinds = { build: 0, review: 0, add: 0 };
  const DAY = { items: [{ time: "07:00", title: "Подъём" }, { time: "08:00", title: "Завтрак" }, { time: "09:00", end: "18:00", title: "Работа" }, { time: "12:00", title: "Обед" }, { time: "17:00", end: "19:00", title: "Спортзал" }, { time: "22:00", title: "Отбой" }], notes: ["«до 18» поставил как конец работы"], suggest: [{ time: "22:30", title: "Чистка зубов" }] };
  await ctx.route("**/generativelanguage.googleapis.com/**", async (route) => {
    const body = route.request().postData() || ""; let text;
    if (body.includes("Автоматические проверки")) { kinds.review++; text = JSON.stringify({ items: [], notes: ["Между работой и обедом нет времени на дорогу"], suggest: [{ time: "22:30", title: "Чистка зубов" }] }); }
    else if (body.includes("Человек дополняет день")) { kinds.add++; text = "```json\n" + JSON.stringify({ ...DAY, items: [...DAY.items, { time: "19:00", title: "Ужин" }] }) + "\n```"; }
    else { kinds.build++; text = "```json\n" + JSON.stringify(DAY) + "\n```"; }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) });
  });
  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  const U = "http://localhost:8099/";
  await p.goto(U); await p.waitForTimeout(500);
  await p.evaluate(async () => { await window.__api("PUT", "/profile", { onboardingDone: true }); });
  await p.reload(); await p.waitForTimeout(800);

  // ---- «+» справа ----
  const nav = await p.evaluate(() => [...document.querySelectorAll(".bottom-nav > *")].map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, cls: e.className }; }));
  const last = nav[nav.length - 1];
  ok("«+» стоит правее всех разделов", nav.slice(0, -1).every((n) => n.l < last.l) && !/nav-item/.test(last.cls));

  // ---- расписание ----
  await p.goto(U + "#/plans?tab=calendar"); await p.waitForTimeout(800);
  ok("вкладка «Расписание»: семь дней недели", (await p.locator('.day-chips[aria-label="День недели"] .chip').count()) === 7);
  ok("первый день недели — понедельник, последний — воскресенье", (await p.locator('.day-chips[aria-label="День недели"] .chip').first().innerText()).startsWith("Пн") && (await p.locator('.day-chips[aria-label="День недели"] .chip').last().innerText()).startsWith("Вс"));
  ok("сегодняшний день отмечен", (await p.locator('.day-chips[aria-label="День недели"] .chip[aria-label*="сегодня"]').count()) === 1);
  ok("ниже есть «Разовые события»", (await p.innerText("body")).includes("Разовые события"));

  await p.locator('.day-chips[aria-label="День недели"] .chip').first().click(); // Пн
  await p.getByLabel("Описание дня").fill("встаю в 7, завтрак в 8, работа с 9 до 18, обед в 12, спать в 22");
  await p.getByRole("button", { name: "Составить день" }).click(); await p.waitForSelector(".sched-preview", { timeout: 8000 });
  const pv = await p.locator(".sched-preview").innerText();
  ok("предпросмотр: дела и замечание ИИ", /07:00\s+Подъём/.test(pv) && /09:00–18:00\s+Работа/.test(pv) && pv.includes("поставил как конец работы"));
  await p.getByRole("button", { name: "Применить" }).click(); await p.waitForTimeout(300);
  ok("день применён: 6 дел в списке", (await p.locator(".sched-list .sched-row").count()) === 6);
  ok("порядок по времени", (await p.locator(".sched-list .sched-time").allInnerTexts()).join(",") === "07:00,08:00,09:00–18:00,12:00,17:00–19:00,22:00");
  ok("правило видит пересечение работы и спортзала, а обед внутри работы не трогает", (await p.locator(".sched-checks").innerText()).includes("«Работа» идёт до 18:00, а «Спортзал»") && !(await p.locator(".sched-checks").innerText()).includes("«Обед»"));
  ok("в «Составить заново» кнопка сменилась", await p.getByRole("button", { name: "Составить заново" }).isVisible());

  // дополнить
  await p.getByLabel("Описание дня").fill("и ужин в семь вечера");
  await p.getByRole("button", { name: "Дополнить день" }).click(); await p.waitForSelector(".sched-preview"); await p.getByRole("button", { name: "Применить" }).click(); await p.waitForTimeout(300);
  ok("дополнено: стало 7 дел, ужин на месте", (await p.locator(".sched-list .sched-row").count()) === 7 && (await p.locator(".sched-list").innerText()).includes("Ужин"));

  // правка вручную
  await p.getByLabel("Изменить: Подъём").click(); await p.getByLabel("Время дела").fill("6:45"); await p.getByRole("button", { name: "Сохранить" }).click(); await p.waitForTimeout(200);
  ok("правка времени: 06:45", (await p.locator(".sched-list .sched-time").first().innerText()) === "06:45");
  await p.getByLabel("Время нового дела").fill("22:30"); await p.getByLabel("Новое дело").fill("Чистка зубов"); await p.getByRole("button", { name: "Добавить" }).first().click(); await p.waitForTimeout(200);
  ok("ручное добавление", (await p.locator(".sched-list").innerText()).includes("22:30") && (await p.locator(".sched-list").innerText()).includes("Чистка зубов"));
  await p.getByLabel("Удалить: Ужин").click(); await p.waitForTimeout(200);
  ok("удаление", !(await p.locator(".sched-list").innerText()).includes("Ужин"));
  await p.getByLabel("Выключить напоминание: Обед").click(); await p.waitForTimeout(200);
  ok("колокольчик выключается", await p.getByLabel("Включить напоминание: Обед").isVisible());

  // совет
  await p.getByRole("button", { name: "Дать совет" }).click(); await p.waitForSelector(".sched-advice");
  ok("совет ИИ показан", (await p.locator(".sched-advice").innerText()).includes("нет времени на дорогу") && kinds.review === 1);
  await p.getByRole("button", { name: /Чистка зубов/ }).filter({ hasText: "+" }).click().catch(() => {});

  // копирование на будни
  await p.getByRole("button", { name: "Скопировать на другие дни" }).click();
  await p.getByRole("button", { name: "Все будни" }).click(); await p.getByRole("button", { name: "Скопировать", exact: true }).click(); await p.waitForTimeout(300);
  await p.locator('.day-chips[aria-label="День недели"] .chip').nth(2).click(); await p.waitForTimeout(200); // Ср
  ok("среда получила день понедельника", (await p.locator(".sched-list .sched-row").count()) >= 6 && (await p.locator(".sched-list").innerText()).includes("06:45"));
  await p.locator('.day-chips[aria-label="День недели"] .chip').nth(5).click(); await p.waitForTimeout(200); // Сб
  ok("суббота осталась пустой", (await p.locator(".sched-list .sched-row").count()) === 0);

  // хранение, копия данных
  const stored = await p.evaluate(() => JSON.parse(localStorage.getItem("navigator:week-schedule")));
  ok("в хранилище дни 1–5", ["1", "2", "3", "4", "5"].every((d) => stored.days[d]?.length >= 6) && !stored.days["6"]);
  const exp = await p.evaluate(async () => { const r = await window.__api("GET", "/account/export"); return new TextDecoder().decode(r.body); }).catch(() => "");
  ok("расписание попадает в копию данных", exp.includes("weekSchedule") && exp.includes("Чистка зубов"));

  // напоминания в браузере: ставим дело на «сейчас» и ждём срабатывания
  await p.evaluate(() => { const d = new Date(Math.ceil((Date.now() + 5000) / 60000) * 60000); const dow = String(d.getDay()); const t = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; const s = { v: 1, days: { [dow]: [{ id: "t1", time: t, end: null, title: "Пора пить воду", remind: true }] } }; localStorage.setItem("navigator:week-schedule", JSON.stringify(s)); window.dispatchEvent(new Event("navigator:schedule-changed")); window.__fired = []; window.addEventListener("navigator:reminder", (e) => window.__fired.push(e.detail.title)); });
  await p.waitForFunction(() => window.__fired.includes("Пора пить воду"), null, { timeout: 130000 }).then(() => ok("напоминание из расписания сработало", true), () => ok("напоминание из расписания сработало", false));


  // расписание недели видно в «Плане на завтра»
  await p.evaluate(() => { const d = new Date(Date.now() + 86400000); localStorage.setItem("navigator:week-schedule", JSON.stringify({ v: 1, days: { [String(d.getDay())]: [{ id: "z1", time: "07:15", end: null, title: "Зарядка по расписанию", remind: true }] } })); });
  await p.goto(U + "#/plan-tomorrow"); await p.reload(); await p.waitForTimeout(1000);
  ok("«План на завтра» показывает дело из расписания недели", /07:15\s+Зарядка по расписанию/.test(await p.locator("body").innerText()));

  // без ключа ИИ
  const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  await ctx2.addInitScript(() => { if (!sessionStorage.getItem("s")) { localStorage.setItem("navigator-debug", "1"); sessionStorage.setItem("s", "1"); } });
  const q = await ctx2.newPage(); await q.goto(U); await q.waitForTimeout(400);
  await q.evaluate(async () => { await window.__api("PUT", "/profile", { onboardingDone: true }); }); await q.goto(U + "#/plans?tab=calendar"); await q.reload(); await q.waitForTimeout(800);
  await q.getByLabel("Описание дня").fill("встаю в 7"); await q.getByRole("button", { name: "Составить день" }).click(); await q.waitForTimeout(400);
  ok("без ключа ИИ: понятное сообщение", (await q.innerText("body")).includes("Мне нужен ИИ"));
  await q.getByLabel("Время нового дела").fill("7:00"); await q.getByLabel("Новое дело").fill("Подъём"); await q.getByRole("button", { name: "Добавить" }).first().click(); await q.waitForTimeout(200);
  ok("без ключа ручной ввод работает", (await q.locator(".sched-list").innerText()).includes("Подъём"));

  ok("ошибок в консоли нет", errs.length === 0); if (errs.length) console.log(errs);
  await b.close();
})();
