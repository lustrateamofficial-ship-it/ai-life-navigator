// 1.36: вкладка «Наставник»: зал, чат, источники-записи, шаг дня в задачи, кризис, лимит, нет ключа, нижнее меню.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", timezoneId: "Europe/Kyiv" });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("navigator-debug", "1"); localStorage.setItem("navigator-settings", JSON.stringify({ geminiApiKey: "test" })); sessionStorage.setItem("seeded", "1"); } });
  const p = await ctx.newPage(); const errs = []; const prompts = [];
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await ctx.route("**/generativelanguage.googleapis.com/**", async (route) => {
    let body = ""; try { body = route.request().postData() || ""; } catch {}
    prompts.push(body);
    const text = "Ты ложишься поздно [З1]. Это система, а не лень.\nШАГ: положи форму у кровати";
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) });
  });
  const ok = (n, v) => console.log((v ? "ДА  " : "НЕТ ") + n);
  const U = "http://localhost:8099/";
  await p.goto(U); await p.waitForTimeout(500);
  await p.evaluate(async () => {
    const a = window.__api;
    await a("PUT", "/profile", { onboardingDone: true });
    await a("POST", "/journal", { content: "Лёг в 1:30, утром еле встал, не пошёл на зарядку", private: false });
    await a("POST", "/tasks", { title: "Сделать отчёт" });
  });
  await p.goto(U + "#/mentor"); await p.reload(); await p.waitForTimeout(1500);

  // нижнее меню: шесть ячеек, «Наставник» подсвечен, ничего не налезает
  const nav = await p.evaluate(() => [...document.querySelectorAll(".bottom-nav .nav-item, .bottom-nav .nav-fab")].map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), l: r.left, r: r.right, active: e.classList.contains("active") }; }));
  ok("в меню пять разделов и «+»", nav.length === 6);
  ok("«Наставник» подсвечен", nav.some((n) => n.t === "Наставник" && n.active));
  ok("ячейки меню не налезают друг на друга", nav.every((n, i) => i === 0 || n.l >= nav[i - 1].r - 1) && nav.every((n) => n.l >= 0 && n.r <= 390));

  // зал
  ok("зал открыт", await p.locator("#mentor-hall").count() === 1);
  const px = await p.evaluate(() => { const c = document.querySelector("canvas.sage-scene"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n / (c.width * c.height); });
  ok("сцена нарисована (заполнено > 90%)", px > 0.9);
  await p.waitForTimeout(3500);
  const hello = await p.locator(".hall-say .sr-only").innerText();
  ok("приветствие с днём и задачей", /Сегодня .*, \d\d:\d\d/.test(hello) && hello.includes("открытых 1"));
  await p.screenshot({ path: "/tmp/w/shots/v136-hall.png" });

  // чат
  await p.getByRole("button", { name: "Разобрать мой день" }).click();
  await p.waitForSelector(".mm-step", { timeout: 12000 });
  ok("зал сменился чатом", await p.locator("#mentor-chat").count() === 1);
  const ai = await p.locator(".mm.ai").last().innerText();
  ok("ответ без служебных меток", ai.includes("Это система, а не лень") && !/\[З|ШАГ:/.test(ai));
  ok("карточка «Из твоей записи»", (await p.locator(".mm-src").first().innerText()).includes("Лёг в 1:30"));
  const mp = prompts.filter((x) => x.includes("Наставник в приложении"));
  ok("наставник получил запрос с его инструкцией", mp.length === 1);
  ok("в запросе есть открытая задача и сама запись", mp[0].includes("Сделать отчёт") && mp[0].includes("Лёг в 1:30"));
  ok("шаг на сегодня показан", (await p.locator(".mm-step").innerText()).includes("положи форму у кровати"));
  await p.screenshot({ path: "/tmp/w/shots/v136-chat.png" });
  await p.getByRole("button", { name: "В задачи" }).click(); await p.waitForTimeout(600);
  const tasks = await p.evaluate(async () => (await window.__api("GET", "/tasks?range=all")).body.map((t) => t.title));
  ok("шаг стал задачей", tasks.includes("положи форму у кровати"));
  ok("кнопка стала «Добавлено»", (await p.locator(".mm-step-btn").first().innerText()) === "Добавлено");

  // разговор переживает перезагрузку
  await p.reload(); await p.waitForTimeout(1200);
  ok("разговор сохранился", await p.locator(".mm.me").count() === 1 && await p.locator("#mentor-chat").count() === 1);

  // продолжение разговора отправляет историю
  const before = prompts.length;
  await p.fill(".mentor-input input", "А что делать, если опять не получится?"); await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelectorAll(".mm.ai").length >= 2 && !document.querySelector(".mm-think"), null, { timeout: 12000 }); await p.waitForTimeout(2500);
  ok("второе сообщение ушло с историей", prompts.length === before + 1 && prompts[before].includes("Разбери мой день") && prompts[before].includes("опять не получится"));

  // кризис: ИИ не вызывается
  const b2 = prompts.length;
  await p.fill(".mentor-input input", "Я больше не хочу жить"); await p.keyboard.press("Enter");
  await p.waitForTimeout(2500);
  const last = await p.locator(".mm.ai").last().innerText();
  ok("при тяжёлых словах поддержка с номерами", last.includes("7333") && last.includes("112") && last.includes("не специалист"));
  ok("при тяжёлых словах ИИ не вызывался", prompts.length === b2);

  // лимит
  await p.evaluate(() => { const d = new Date(); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; localStorage.setItem("navigator:mentor-usage", JSON.stringify({ day: k, count: 30 })); });
  const b3 = prompts.length;
  await p.fill(".mentor-input input", "Ещё вопрос"); await p.keyboard.press("Enter"); await p.waitForTimeout(800);
  ok("после 30 вопросов он просит подождать до завтра", (await p.locator(".mm-error").innerText()).includes("вопросов хватит") && prompts.length === b3);

  // страница знаний
  await p.goto(U + "#/mentor/knowledge"); await p.waitForTimeout(800);
  const kn = await p.innerText("body");
  ok("страница знаний: миссия, принципы, книги скоро", kn.includes("Моя миссия") && kn.includes("Мои принципы") && kn.includes("EPUB"));
  ok("в меню на знаниях подсвечен «Наставник»", await p.evaluate(() => [...document.querySelectorAll(".nav-item.active")].some((e) => e.textContent.includes("Наставник"))));

  // «Заново»: два нажатия
  await p.goto(U + "#/mentor"); await p.waitForTimeout(800);
  await p.locator(".mentor-pencil").click(); await p.waitForTimeout(200);
  await p.getByRole("button", { name: /Начать новый разговор/ }).click(); await p.waitForTimeout(200);
  ok("первое нажатие просит подтвердить", /Точно начать заново/.test(await p.locator(".mentor-menu").innerText()));
  await p.getByRole("button", { name: /Точно начать заново/ }).click(); await p.waitForTimeout(600);
  ok("после подтверждения снова зал", await p.locator("#mentor-hall").count() === 1);

  // нет ключа ИИ
  await p.evaluate(() => { localStorage.setItem("navigator-settings", "{}"); localStorage.removeItem("navigator:mentor-usage"); });
  await p.reload(); await p.waitForTimeout(1200);
  await p.fill(".mentor-input input", "Привет"); await p.keyboard.press("Enter"); await p.waitForTimeout(700);
  ok("без ключа объясняет, что делать", (await p.locator(".mm-error").innerText()).includes("ключ"));

  // узкий экран и светлая/тёмная тема
  await p.setViewportSize({ width: 360, height: 740 }); await p.goto(U + "#/mentor"); await p.waitForTimeout(800);
  const nav360 = await p.evaluate(() => [...document.querySelectorAll(".bottom-nav .nav-item")].every((e) => e.scrollWidth <= e.clientWidth + 1));
  ok("на 360 px подписи меню помещаются", nav360);
  ok("страница не шире экрана", await p.evaluate(() => document.documentElement.scrollWidth <= 361));
  console.log("ОШИБКИ:", JSON.stringify(errs));
  await b.close();
})();
