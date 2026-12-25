// Читаемость всего, что человек пишет и хранит: поля ввода (введённый текст и подсказки), вкладки Планы и Наставник,
// обе темы приложения, обе темы Наставника. Контраст не ниже 4.5 (для подсказок 3).
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const bad = new Map();
  const cases = [];
  for (const scheme of ["light", "dark"]) for (const mt of ["dark", "light"]) cases.push({ scheme, mt });
  for (const { scheme, mt } of cases) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", colorScheme: scheme, timezoneId: "Europe/Kyiv" });
    await ctx.addInitScript((mt) => { if (!sessionStorage.getItem("s")) { localStorage.setItem("navigator-debug", "1"); localStorage.setItem("navigator:mentor-theme", mt); sessionStorage.setItem("s", "1"); } }, mt);
    const p = await ctx.newPage();
    await p.goto("http://localhost:8099/"); await p.waitForTimeout(500);
    await p.evaluate(async () => { const a = window.__api; await a("PUT", "/profile", { onboardingDone: true }); await a("POST", "/tasks", { title: "Задача" }); await a("POST", "/goals", { title: "Цель" }); await a("POST", "/journal", { content: "Запись", private: false }); await a("POST", "/habits", { title: "Привычка" }).catch(() => 0); localStorage.setItem("navigator:mentor-chat", JSON.stringify([{ id: "a", role: "user", content: "Вопрос", at: Date.now() }, { id: "b", role: "assistant", content: "Ответ", at: Date.now(), step: "Шаг", sources: [{ id: "З1", date: "20 дек", text: "Запись" }], books: [{ id: "К1", book: "Книга", author: "Автор", chapter: "Глава", text: "Текст" }] }])); });
    const routes = ["", "journal", "plans", "plans?tab=goals", "plans?tab=calendar", "mentor", "mentor/knowledge", "plan-tomorrow", "week-review", "me", "habits", "finance", "mission", "portrait", "settings", "ideas", "memory"];
    for (const r of routes) {
      await p.goto("http://localhost:8099/#/" + r); await p.reload(); await p.waitForTimeout(500);
      // вводим текст во все поля, чтобы проверить цвет введённого
      await p.evaluate(() => { for (const el of document.querySelectorAll("input:not([type=file]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=date]):not([type=time]):not([type=datetime-local]), textarea")) { try { const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, "Текст"); el.dispatchEvent(new Event("input", { bubbles: true })); } catch {} } });
      await p.waitForTimeout(150);
      const found = await p.evaluate(() => {
        const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,\/]+/).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] === undefined ? 1 : v[3] }; };
        const lum = ({ r, g, b }) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const bgOf = el => { let layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } } let base = { r: 255, g: 255, b: 255 }; for (const c of layers.reverse()) base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) }; return base; };
        const ratioOf = (fg, bg) => { const a = fg.a; const f = { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) }; const L1 = lum(f), L2 = lum(bg); return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); };
        const out = [];
        const shown = el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.visibility !== "hidden" && cs.display !== "none" && r.width > 0 && r.height > 0 && !el.disabled; };
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n; (n = walker.nextNode()); ) {
          const t = n.textContent.trim(); if (!t) continue; const el = n.parentElement; if (!el || !shown(el) || el.closest("[disabled]") || el.closest("script,style,option")) continue;
          const cs = getComputedStyle(el); const fg = parse(cs.color); if (!fg) continue;
          const ratio = ratioOf(fg, bgOf(el)); const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 700; const large = size >= 24 || (size >= 18.66 && bold);
          if (ratio < (large ? 3 : 4.5)) out.push(`${ratio.toFixed(2)} «${t.slice(0, 28)}» ${size}px ${el.className.toString().slice(0, 24)}`);
        }
        for (const el of document.querySelectorAll("input, textarea, select")) {
          if (!shown(el)) continue; const cs = getComputedStyle(el); if (["checkbox", "radio", "file", "range", "hidden"].includes(el.type)) continue;
          const fg = parse(cs.webkitTextFillColor && cs.webkitTextFillColor.startsWith("rgb") ? cs.webkitTextFillColor : cs.color); if (!fg) continue;
          const ratio = ratioOf(fg, bgOf(el));
          if (el.value && ratio < 4.5) out.push(`ВВОД ${ratio.toFixed(2)} «${String(el.value).slice(0, 20)}» ${el.tagName}.${el.className.toString().slice(0, 20)}`);
          if (el.placeholder && !el.value) { const pc = getComputedStyle(el, "::placeholder"); const pf = parse(pc.color); if (pf) { const r2 = ratioOf(pf, bgOf(el)); if (r2 < 3) out.push(`ПОДСКАЗКА ${r2.toFixed(2)} «${el.placeholder.slice(0, 20)}» ${el.className.toString().slice(0, 20)}`); } }
        }
        return out;
      });
      for (const f of found) { const k = `${scheme}/наставник-${mt} | ${f}`; if (!bad.has(k)) bad.set(k, r || "сегодня"); }
    }
    await ctx.close();
  }
  console.log("мало контраста:", bad.size);
  for (const [k, r] of [...bad.entries()].slice(0, 60)) console.log("  " + k + "  [" + r + "]");
  await b.close();
  process.exit(bad.size ? 1 : 0);
})();
