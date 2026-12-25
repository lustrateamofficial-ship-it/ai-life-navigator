import { isAnyAiConfigured } from "../../config/env.js";
import { generateRouterOrSpecialistText } from "./textGeneration.js";
import { checkDay, parseAiDay, type AiDay, type DayNote, type SchedItem } from "./scheduleCore.js";

const SYSTEM = `Ты помощник по распорядку дня в приложении Ego. Говоришь по-русски, коротко и по делу, на «ты».
Отвечай ТОЛЬКО валидным JSON без пояснений и без markdown-обрамления.
Формат: {"items":[{"time":"07:30","end":null,"title":"Подъём"}],"notes":["..."],"suggest":[{"time":"22:30","end":null,"title":"Чистка зубов"}]}
Время только в 24-часовом виде «ЧЧ:ММ». Названия коротко, как сказал человек, с заглавной буквы.
Не выдумывай пунктов, которых человек не называл: недостающее предлагай только в поле suggest, не в items.`;

function list(items: SchedItem[]): string {
  return items.length ? items.map((i) => `${i.time}${i.end ? `–${i.end}` : ""} ${i.title}`).join("\n") : "(пусто)";
}

// Из свободного текста собирает расписание дня. mode "replace" — текст описывает день целиком; "add" — дополняет уже имеющееся.
export async function buildDay(dayName: string, text: string, current: SchedItem[], mode: "replace" | "add"): Promise<AiDay & { checks: DayNote[] }> {
  if (!isAnyAiConfigured()) throw Object.assign(new Error("AI temporarily unavailable"), { code: "AI_NOT_CONFIGURED" });
  const prompt = `День: ${dayName}.
${mode === "add" ? `Уже есть в расписании:\n${list(current)}\n\nЧеловек дополняет день. Верни в items ПОЛНЫЙ итоговый список: старое плюс новое.` : "Человек описывает день целиком. Верни в items весь день."}
Текст человека: «${text.slice(0, 2000)}»

Правила:
- «встаю в 7» → Подъём 07:00; «на работу к 9» → Выход на работу в 09:00 или Работа с 09:00, как понятнее; «до 18» ставь в end.
- Если время не названо, но очевидно из слов («утром», «вечером»), ставь разумное: утром 08:00, днём 13:00, вечером 19:00.
- Если два пункта пересекаются, не двигай их молча: оставь как сказал человек и напиши об этом в notes.
- В notes: до 3 коротких замечаний о том, что ты понял иначе или не смог понять. Если всё ясно, notes пустой.
- В suggest: до 3 важных пунктов, которых явно не хватает (еда, отбой, чистка зубов), с разумным временем. Если не хватает ничего, пусто.`;
  const raw = await generateRouterOrSpecialistText({ system: SYSTEM, prompt, maxTokens: 900 });
  const out = parseAiDay(raw);
  return { ...out, checks: checkDay(out.items) };
}

// Совет по дню: правила уже посчитаны (checks), ИИ их объясняет и добавляет своё. Расписание не меняет, только предлагает.
export async function reviewDay(dayName: string, items: SchedItem[], nextDay: SchedItem[]): Promise<{ notes: string[]; suggest: SchedItem[]; checks: DayNote[] }> {
  if (!isAnyAiConfigured()) throw Object.assign(new Error("AI temporarily unavailable"), { code: "AI_NOT_CONFIGURED" });
  const checks = checkDay(items, nextDay);
  const prompt = `День: ${dayName}.
Расписание:
${list(items)}

Следующий день (для подсчёта сна):
${list(nextDay)}

Автоматические проверки нашли:
${checks.length ? checks.map((c) => `- ${c.text}`).join("\n") : "- ничего"}

Задача: оцени, всё ли человек успевает в этот день. Верни в notes от 2 до 4 коротких советов: что поправить и почему (время на дорогу, отдых между делами, сон, еда, подготовка ко сну). Не повторяй проверки дословно. Расписание не переписывай: items верни пустым.
В suggest: до 3 пунктов, которые стоит добавить, с временем (например «Чистка зубов» в 22:30). Только если они действительно нужны.`;
  const raw = await generateRouterOrSpecialistText({ system: SYSTEM, prompt, maxTokens: 700 });
  const out = parseAiDay(raw);
  return { notes: out.notes, suggest: out.suggest, checks };
}
