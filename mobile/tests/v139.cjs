// 1.39.0: ровная нижняя панель, иконка Наставника, карандаш и тема Наставника, лицо в кружке, погода день/ночь.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const ok = (n, v) => console.log((v ? "ДА  " : "НЕТ ") + n);
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const errs = [];
  for (const width of [320, 360, 390]) {
    const ctx = await b.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block", timezoneId: "Europe/Kyiv" });
    await ctx.addInitScript(() => { if (!sessionStorage.getItem("s")) { localStorage.setItem("navigator-debug", "1"); sessionStorage.setItem("s", "1"); } });
    const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
    await p.goto("http://localhost:8099/"); await p.waitForTimeout(400);
    await p.evaluate(async () => { await window.__api("PUT", "/profile", { onboardingDone: true }); });
    await p.reload(); await p.waitForTimeout(800);
    const nav = await p.evaluate(() => [...document.querySelectorAll(".bottom-nav > *")].map((e) => { const r = e.getBoundingClientRect(); const sp = e.querySelector("span"); return { l: r.left, w: r.width, over: sp ? sp.scrollWidth > sp.clientWidth + 1 : false }; }));
    const items = nav.slice(0, 5);
    const widths = items.map((n) => Math.round(n.w));
    ok(`${width}px: пять разделов одной ширины (${widths.join("/")})`, Math.max(...widths) - Math.min(...widths) <= 1);
    ok(`${width}px: подписи не вылезают за свой столбец`, !items.some((n) => n.over));
    ok(`${width}px: панель не шире экрана`, nav[nav.length - 1].l + nav[nav.length - 1].w <= width + 1);
    await ctx.close();
  }

  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", timezoneId: "Europe/Kyiv" });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem("s")) { localStorage.setItem("navigator-debug", "1"); sessionStorage.setItem("s", "1"); } });
  const hourly = { time: [], temperature_2m: [], apparent_temperature: [], weather_code: [], precipitation_probability: [], wind_gusts_10m: [] };
  const dates = [...Array(9)].map((_, i) => key(new Date(Date.now() + i * 86400000)));
  for (const d of dates) for (let h = 0; h < 24; h++) { const day = h >= 8 && h < 16; hourly.time.push(`${d}T${String(h).padStart(2, "0")}:00`); hourly.temperature_2m.push(day ? 3 : -4); hourly.apparent_temperature.push(day ? 0 : -9); hourly.weather_code.push(day ? 61 : 0); hourly.precipitation_probability.push(day ? 70 : 0); hourly.wind_gusts_10m.push(day ? 11 : 2); }
  await ctx.route("**/api.open-meteo.com/**", (r) => r.fulfill({ json: { hourly, daily: { time: dates, weather_code: dates.map(() => 61), temperature_2m_max: dates.map(() => 3), temperature_2m_min: dates.map(() => -4), precipitation_probability_max: dates.map(() => 70), sunrise: dates.map((d) => `${d}T08:00`), sunset: dates.map((d) => `${d}T16:00`) } } }));
  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  await p.goto("http://localhost:8099/"); await p.waitForTimeout(500);
  await p.evaluate(async () => { await window.__api("PUT", "/profile", { onboardingDone: true }); localStorage.setItem("navigator:daily", JSON.stringify({ city: "Киев", lat: 50.4, lon: 30.5 })); });
  await p.reload(); await p.waitForTimeout(800);

  // ---- иконка ----
  const icons = await p.evaluate(() => [...document.querySelectorAll(".bottom-nav .nav-item")].map((a) => ({ t: a.innerText.trim(), d: a.querySelector("svg").innerHTML })));
  const me = icons.find((i) => i.t === "Я"), mentor = icons.find((i) => i.t === "Наставник");
  ok("иконка Наставника отличается от иконки «Я»", mentor && me && mentor.d !== me.d && !/circle/.test(mentor.d));

  // ---- погода день/ночь ----
  await p.goto("http://localhost:8099/#/plan-tomorrow"); await p.waitForTimeout(1500);
  const wx = await p.locator(".wx").innerText().catch(() => "");
  ok("погода на завтра: отдельные строки День и Ночь", /День/.test(wx) && /Ночь/.test(wx));
  ok("днём +3, дождь 70%, ветер до 11 м/с", /\+3°/.test(wx) && /дождь/.test(wx) && /70%/.test(wx) && /11 м\/с/.test(wx));
  ok("ночью −4, ясно, как ощущается", /−4|-4/.test(wx) && /ясно/.test(wx) && /ощущается/.test(wx));
  await p.screenshot({ path: "/tmp/w/shots/v139-weather.png" });

  // ---- Наставник: карандаш, тема, лицо ----
  await p.goto("http://localhost:8099/#/mentor"); await p.waitForTimeout(1500);
  ok("в зале есть карандаш справа вверху", (await p.locator(".mentor-pencil").count()) === 1);
  const pb = await p.locator(".mentor-pencil").boundingBox();
  ok("карандаш в правом верхнем углу", pb && pb.x + pb.width > 390 - 24 && pb.y < 60);
  ok("по умолчанию тема Наставника тёмная", (await p.locator(".mentor-root").getAttribute("data-mt")) === "dark");
  await p.locator(".mentor-pencil").click(); await p.waitForTimeout(300);
  const menu = await p.locator(".mentor-menu").innerText();
  ok("в шторке: вся информация, тема, настройки", /Вся информация/.test(menu) && /Тёмная/.test(menu) && /Светлая/.test(menu) && /настройки/.test(menu));
  ok("в шторке из зала нет «начать новый разговор»", !/Начать новый разговор/.test(menu));
  await p.getByRole("button", { name: "Светлая" }).click(); await p.waitForTimeout(200);
  ok("тема переключилась на светлую", (await p.locator(".mentor-root").getAttribute("data-mt")) === "light" && await p.evaluate(() => document.body.classList.contains("mt-light")));
  const lightBg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok("фон страницы светлый", /24[0-9], 24[0-9]/.test(lightBg) || /246/.test(lightBg));
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  ok("шторка закрылась по Escape", (await p.locator(".mentor-menu").count()) === 0);
  await p.reload(); await p.waitForTimeout(1200);
  ok("тема запомнилась после перезапуска", (await p.locator(".mentor-root").getAttribute("data-mt")) === "light");
  await p.fill(".mentor-input input", "Текст в светлой теме");
  const inClr = await p.evaluate(() => { const i = document.querySelector(".mentor-input input"); return getComputedStyle(i).color; });
  ok("введённый текст тёмный на светлом фоне: " + inClr, /rgb\(29, 38, 33\)/.test(inClr));
  await p.locator(".mentor-pencil").click(); await p.getByRole("button", { name: "Тёмная" }).click(); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  const inClr2 = await p.evaluate(() => getComputedStyle(document.querySelector(".mentor-input input")).color);
  ok("в тёмной теме текст светлый: " + inClr2, /rgb\(238, 243, 240\)/.test(inClr2));

  // чат: карандаш вместо «Знания» и «Заново», лицо видно целиком
  await p.evaluate(() => localStorage.setItem("navigator:mentor-chat", JSON.stringify([{ id: "a", role: "user", content: "Вопрос", at: Date.now() }, { id: "b", role: "assistant", content: "Ответ наставника", at: Date.now(), step: "Сделать шаг" }])));
  await p.reload(); await p.waitForTimeout(1500);
  ok("в чате один карандаш, отдельных «Знания»/«Заново» в шапке нет", (await p.locator(".mentor-top .mentor-pencil").count()) === 1 && (await p.locator(".mentor-top .mentor-link").count()) === 0);
  const face = await p.evaluate(() => { const c = document.querySelector(".sage-face"); const x = c.getContext("2d"); const d = x.getImageData(0, 0, c.width, c.height).data; const rowWhite = (y0, y1) => { let n = 0; for (let y = y0; y < y1; y++) for (let xx = 0; xx < c.width; xx++) { const i = (y * c.width + xx) * 4; if (d[i] > 225 && d[i + 1] > 225 && d[i + 2] > 215) n++; } return n; }; const skin = (() => { let n = 0; for (let y = 0; y < c.height; y++) for (let xx = 0; xx < c.width; xx++) { const i = (y * c.width + xx) * 4; if (d[i] > 190 && d[i + 1] > 140 && d[i + 1] < 190 && d[i + 2] < 140) n++; } return n; })(); return { w: c.width, h: c.height, beardLow: rowWhite(19, 27), skin }; });
  ok(`лицо: окно ${face.w}×${face.h}, внизу видна борода, есть лицо (кожа ${face.skin} px)`, face.w === 28 && face.beardLow >= 20 && face.skin >= 40);
  await p.screenshot({ path: "/tmp/w/shots/v139-chat.png" });
  await p.locator(".mentor-pencil").click(); await p.waitForTimeout(300);
  ok("из чата в шторке есть «Начать новый разговор»", /Начать новый разговор/.test(await p.locator(".mentor-menu").innerText()));
  await p.getByRole("button", { name: /Начать новый разговор/ }).click(); await p.waitForTimeout(200);
  ok("первое нажатие просит подтверждения", /Точно/.test(await p.locator(".mentor-menu").innerText()));
  await p.getByRole("button", { name: /Точно начать заново/ }).click(); await p.waitForTimeout(500);
  ok("второе нажатие стирает переписку и возвращает в зал", (await p.locator("#mentor-hall").count()) === 1);
  await p.locator(".mentor-pencil").click(); await p.getByRole("link", { name: /Вся информация/ }).click(); await p.waitForTimeout(600);
  ok("«Вся информация» открывает знания наставника", /mentor\/knowledge/.test(p.url()));
  ok("после ухода с вкладки её тема не красит остальные экраны", !(await p.evaluate(() => document.body.classList.contains("mt-dark") || document.body.classList.contains("mt-light"))));
  console.log("ОШИБКИ:", JSON.stringify(errs));
  await b.close();
})();
