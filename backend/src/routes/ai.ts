import { Router } from "express";
import { z } from "zod";
import { chat, nextBestAction, whyDidIStop, analyzePeriod } from "../services/ai/orchestrator.js";
import { isAiConfigured, isAnyAiConfigured } from "../config/env.js";
import { bookVoice, mentorReply } from "../services/ai/mentor.js";
import { buildDay, reviewDay } from "../services/ai/schedule.js";
import { DAY_NAMES, normalizeItems } from "../services/ai/scheduleCore.js";

export const aiRouter = Router();

function aiUnavailableResponse(res: any) {
  // Раздел 48: "AI временно недоступен. Основные функции продолжают работать."
  return res.status(503).json({ error: "AI временно недоступен. Основные функции продолжают работать." });
}

aiRouter.post("/chat", async (req, res) => {
  // БАГ (найден при аудите): раньше гейтилось только Anthropic-ключом, хотя chat()
  // внутри идёт через слой [2] (роутер/специалист) — Gemini → Groq → Anthropic.
  // С isAiConfigured() человек, настроивший только бесплатные Gemini+Groq без
  // Anthropic, получал бы здесь 503, хотя чат прекрасно работал бы через них.
  if (!isAnyAiConfigured()) return aiUnavailableResponse(res);

  const parsed = z.object({ message: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  try {
    const reply = await chat(req.userId!, parsed.data.message);
    res.json({ reply });
  } catch (err) {
    console.error("[ai/chat]", err);
    aiUnavailableResponse(res);
  }
});

aiRouter.post("/next-action", async (req, res) => {
  try {
    // nextBestAction сам умеет работать в облегчённом режиме без AI-ключа (раздел 8).
    const result = await nextBestAction(req.userId!, req.body?.availableMinutes);
    res.json(result);
  } catch (err) {
    console.error("[ai/next-action]", err);
    aiUnavailableResponse(res);
  }
});

// POST /ai/analyze — { kind: "why_stopped" | "weekly" | "monthly" }
// Здесь isAiConfigured() (не isAnyAiConfigured()) — осознанно: и whyDidIStop(),
// и analyzePeriod() внутри идут через verifier-слой, который всегда на Anthropic.
aiRouter.post("/analyze", async (req, res) => {
  if (!isAiConfigured()) return aiUnavailableResponse(res);

  const kind = req.body?.kind;
  try {
    if (kind === "why_stopped") {
      const answer = await whyDidIStop(req.userId!);
      return res.json({ answer });
    }
    if (kind === "weekly" || kind === "monthly") {
      const result = await analyzePeriod(req.userId!, kind === "weekly" ? "week" : "month");
      return res.json(result);
    }
    res.status(400).json({ error: "Unknown analysis kind" });
  } catch (err) {
    console.error("[ai/analyze]", err);
    aiUnavailableResponse(res);
  }
});

// POST /ai/mentor — { messages: [{ role: "user" | "assistant", content }] }
// Наставник отвечает по записям, задачам, привычкам, миссии и принципам. Личные записи в ИИ не уходят.
aiRouter.post("/mentor", async (req, res) => {
  const parsed = z
    .object({
      messages: z
        .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) }))
        .min(1)
        .max(30),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Пустое сообщение" });
  try {
    const out = await mentorReply(req.userId!, req.userTimezone ?? "UTC", parsed.data.messages);
    res.json(out);
  } catch (err) {
    console.error("[ai/mentor]", err);
    aiUnavailableResponse(res);
  }
});

// POST /ai/schedule: расписание недели. mode "build": текст человека → пункты дня; mode "review": совет по дню.
const schedItemSchema = z.object({ time: z.string().max(8), end: z.string().max(8).nullable().optional(), title: z.string().max(120), remind: z.boolean().optional() });
aiRouter.post("/schedule", async (req, res) => {
  const parsed = z
    .object({
      mode: z.enum(["build", "review"]),
      day: z.number().int().min(0).max(6),
      text: z.string().trim().max(2000).optional(),
      add: z.boolean().optional(),
      items: z.array(schedItemSchema).max(60).default([]),
      nextDay: z.array(schedItemSchema).max(60).default([]),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Не разобрал запрос" });
  const { mode, day, text, add, items, nextDay } = parsed.data;
  const name = DAY_NAMES[day]!;
  try {
    if (mode === "build") {
      if (!text) return res.status(400).json({ error: "Напиши, как проходит день" });
      return res.json(await buildDay(name, text, normalizeItems(items), add ? "add" : "replace"));
    }
    res.json(await reviewDay(name, normalizeItems(items), normalizeItems(nextDay)));
  } catch (err) {
    console.error("[ai/schedule]", err);
    aiUnavailableResponse(res);
  }
});

// POST /ai/book-voice — { title, author, sample } → { voice }: портрет автора загруженной книги.
aiRouter.post("/book-voice", async (req, res) => {
  const parsed = z.object({ title: z.string().trim().min(1).max(300), author: z.string().trim().max(300).default(""), sample: z.string().trim().min(200).max(8000) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Мало текста для портрета" });
  try {
    res.json({ voice: await bookVoice(parsed.data.title, parsed.data.author, parsed.data.sample) });
  } catch (err) {
    console.error("[ai/book-voice]", err);
    aiUnavailableResponse(res);
  }
});
