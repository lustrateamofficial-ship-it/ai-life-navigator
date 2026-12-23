import { prisma } from "../../db/prisma.js";
import { isAnyAiConfigured } from "../../config/env.js";
import { localDateOnly } from "../../utils/userTime.js";
import { generateRouterOrSpecialistText } from "./textGeneration.js";
import { getLatestPortrait } from "./selfPortrait.js";
import { detectCrisis } from "../distressDetection.js";
import { pickRelevantEntries, parseMentorOutput, mentorCrisisText, shortDate, type EntryLite, type MentorBookSource, type MentorMessage, type MentorReply, type MentorSource } from "./mentorCore.js";
import { bestExcerpt, getBookProvider, type SearchQuery } from "./bookSearch.js";

export type { MentorMessage, MentorReply, MentorSource, MentorBookSource };

// Наставник: мудрец, который знает записи, задачи, привычки, миссию и принципы человека
// и отвечает по текущей ситуации. Строгий, но справедливый; не психотерапевт.
// Книги (EPUB) подключаются отдельной версией: пока в промпте прямо сказано не выдумывать цитаты.

const MENTOR_BASE = `Ты — Наставник в приложении Ego: старый мудрый человек с гор Японии, который сидит на татами среди книг.
Говори по-русски, на «ты», спокойно и коротко: обычно 3–6 предложений. Образ мудреца не обыгрывай и не называй себя мудрецом, просто говори как он.
Характер: строгий, но справедливый. Называй прямо то, что видишь в данных человека, без лести и без упрёков ради упрёков. Не соглашайся с самообвинениями вроде «я такой», если данные говорят о другом: покажи, что за этим стоит на самом деле. Хвали за реальные шаги, а не вообще.
Ты не психотерапевт и не ставишь диагнозов. Не выдавай корреляцию за причину.
Опирайся только на то, что есть в контексте. Если данных не хватает — скажи об этом и задай не больше двух коротких вопросов, и только если без ответа совет будет пустым. Не допрашивай: если человек уже ответил, давай совет.
Записи из дневника в контексте помечены как [З1], [З2] и так далее. Когда опираешься на запись, поставь её метку в тексте, например «[З2]». Не придумывай меток и не цитируй записи, которых нет.
BOOKS_RULES
Принципы и поле «кем хочет стать» — рамка для твоего тона и ориентир для совета, а не факт для пересказа.
Если уместно, в самом конце ответа добавь отдельную строку «ШАГ: …» — один конкретный шаг на 2 минуты, который можно сделать сегодня. Не в каждом ответе, только когда есть что сделать.
Если человеку тяжело, сначала поддержи по-человечески, коротко. Не давай медицинских советов.`;

const NO_BOOKS = "Книги пока не загружены: не цитируй книги и не называй их авторов как источник, не выдумывай цитат. Можешь говорить общими словами мудрости, но называй это своим мнением.";
const WITH_BOOKS = `Человек дал тебе свои книги. Ниже даны голоса их авторов и места из книг, найденные под его ситуацию (метки [К1], [К2]).
Манеру и ценности авторов впитай как свой характер, но не изображай автора и не говори его словами дословно.
Ссылайся на найденное место меткой, например «[К2]», только если оно действительно подходит к ситуации. Не натягивай: если ничего не подходит, не ссылайся на книги совсем, а скажи, что в книгах по этой теме нет подходящего.
Не приписывай автору того, чего нет в самом месте. Мысль автора пересказывай своими словами; прямая цитата не длиннее одной фразы. Не называй авторов и книги, которых нет в контексте.`;

export function mentorSystem(hasBooks: boolean): string {
  return MENTOR_BASE.replace("BOOKS_RULES", hasBooks ? WITH_BOOKS : NO_BOOKS);
}
export const MENTOR_SYSTEM = mentorSystem(false);


// ---------- сбор контекста ----------

async function buildMentorContext(userId: string, timezone: string, query: string) {
  const now = new Date();
  const startToday = localDateOnly(now, timezone);
  const since = new Date(now.getTime() - 14 * 86400_000);

  const [mission, principles, tasks, doneToday, habits, entries, portrait] = await Promise.all([
    prisma.mission.findUnique({ where: { userId } }),
    prisma.memoryItem.findMany({ where: { userId, type: "principle" }, orderBy: { createdAt: "desc" }, take: 20, select: { content: true } }),
    prisma.task.findMany({ where: { userId, status: { not: "done" } }, orderBy: { createdAt: "desc" }, take: 12 }),
    prisma.task.findMany({ where: { userId, status: "done", completedAt: { gte: startToday } }, take: 20 }),
    prisma.habit.findMany({ where: { userId, status: "active" }, include: { logs: { orderBy: { date: "desc" }, take: 7 } } }),
    // Записи с пометкой «личная» (если такая есть в базе) в ИИ не уходят.
    prisma.journalEntry.findMany({ where: { userId, isPrivate: false }, orderBy: { createdAt: "desc" }, take: 120 }),
    getLatestPortrait(userId).catch(() => null),
  ]);

  const recent = (entries as EntryLite[]).filter((e) => e.createdAt >= since).slice(0, 5);
  const older = (entries as EntryLite[]).filter((e) => e.createdAt < since);
  const relevant = pickRelevantEntries(older, query, 3);
  const picked = [...recent, ...relevant].slice(0, 8);
  const sources: MentorSource[] = picked.map((e, i) => ({ id: `З${i + 1}`, date: shortDate(e.createdAt), text: e.content.replace(/\s+/g, " ").trim().slice(0, 350) }));

  const overdue = tasks.filter((t: any) => t.deadline && t.deadline < startToday).length;
  const habitLines = habits.map((h: any) => `${h.title}: серия ${h.streak} дн., за последние 7 записей отмечено ${h.logs.filter((l: any) => l.completed).length}`);
  const mi: any = mission ?? {};
  const lines: string[] = [];
  lines.push(`Сейчас: ${now.toLocaleString("ru-RU", { timeZone: timezone, weekday: "long", hour: "2-digit", minute: "2-digit" })}.`);
  if (mission) {
    if (mi.whoToBecome) lines.push(`Кем хочет стать: ${mi.whoToBecome}`);
    if (mi.whatToAchieve) lines.push(`Чего хочет достичь: ${mi.whatToAchieve}`);
    if (mi.whyImportant) lines.push(`Почему это важно: ${mi.whyImportant}`);
    if (mi.whatToAvoid) lines.push(`Чего хочет избегать: ${mi.whatToAvoid}`);
  }
  if (principles.length) lines.push(`Его принципы:\n- ${principles.map((p: any) => p.content).join("\n- ")}`);
  lines.push(`Задач выполнено сегодня: ${doneToday.length}. Открытых: ${tasks.length}, из них просрочено: ${overdue}.`);
  if (tasks.length) lines.push(`Открытые задачи: ${tasks.map((t: any) => t.title).slice(0, 8).join("; ")}`);
  if (habitLines.length) lines.push(`Привычки в работе:\n- ${habitLines.join("\n- ")}`);
  const voice = (portrait?.content as { advisorVoice?: string } | null)?.advisorVoice;
  if (voice) lines.push(`Как лучше разговаривать с этим человеком: ${voice}`);
  if (sources.length) lines.push(`Записи из дневника:\n${sources.map((s) => `[${s.id}] ${s.date}: ${s.text}`).join("\n")}`);
  else lines.push("Записей в дневнике за последние недели нет.");
  return { text: lines.join("\n"), sources };
}

// ---------- ответ ----------

export async function mentorReply(userId: string, timezone: string, messages: MentorMessage[]): Promise<MentorReply> {
  const last = [...messages].reverse().find((m) => m.role === "user");
  if (!last) throw Object.assign(new Error("Пустой разговор"), { code: "EMPTY" });
  // Тяжёлые слова: разбор дел не продолжаем, даём поддержку без обращения к ИИ.
  if (detectCrisis(last.content)) return { reply: mentorCrisisText(timezone), step: null, sources: [], crisis: true };
  if (!isAnyAiConfigured()) throw Object.assign(new Error("AI temporarily unavailable"), { code: "AI_NOT_CONFIGURED" });

  const recentUser = messages.filter((m) => m.role === "user").slice(-2).map((m) => m.content).join(" ");
  const ctx = await buildMentorContext(userId, timezone, recentUser);
  const dialog = messages
    .slice(-10)
    .map((m) => `${m.role === "user" ? "Человек" : "Наставник"}: ${m.content.slice(0, 1500)}`)
    .join("\n");

  // Книги: ситуация переписывается в поисковые запросы, по ним ищутся места, а отвечающая модель сама
  // решает, какие из них действительно подходят (и ссылается только на такие).
  const books = await findBookPassages(recentUser, last.content);
  const bookBlock = books.hasBooks
    ? `\n\nКниги человека. Голоса авторов:\n${books.voices.length ? books.voices.map((v) => `- «${v.title}»${v.author ? ` (${v.author})` : ""}: ${v.voice.slice(0, 700)}`).join("\n") : "портреты авторов ещё не составлены"}\n${
        books.sources.length
          ? `Найденные места:\n${books.sources.map((b) => `[${b.id}] «${b.book}», ${b.chapter}: ${b.text}`).join("\n")}`
          : "По этой теме в книгах подходящих мест не нашлось: не ссылайся на книги."
      }`
    : "";
  const prompt = `Что ты знаешь о человеке:\n${ctx.text}${bookBlock}\n\nРазговор:\n${dialog}\n\nОтветь на последнее сообщение человека.`;
  const raw = await generateRouterOrSpecialistText({ system: mentorSystem(books.hasBooks), prompt, maxTokens: 800 });
  const parsed = parseMentorOutput(raw, ctx.sources, books.sources);
  // человеку показывается только самая подходящая часть найденного места
  const cards = parsed.books.map((b) => ({ ...b, text: b.excerpt ?? b.text.slice(0, 240) }));
  return { reply: parsed.reply || raw.trim(), step: parsed.step, sources: parsed.sources, books: cards };
}

const BOOK_TEXT_MAX = 900;

async function rewriteQueries(situation: string): Promise<string[]> {
  try {
    const out = await generateRouterOrSpecialistText({
      system: "Ты помогаешь искать нужные места в книгах по саморазвитию. Отвечай только списком запросов, по одному в строке, без нумерации и пояснений.",
      prompt: `Человек пишет: «${situation.slice(0, 800)}»\n\nСоставь 3 коротких поисковых запроса (по 4–8 слов) для поиска в книгах. Каждый запрос — о сути проблемы или об идее, которая могла бы помочь: понятия и синонимы, а не пересказ. Пиши по-русски.`,
      maxTokens: 120,
    });
    return out
      .split("\n")
      .map((l) => l.replace(/^[\s\-*•\d.)]+/, "").replace(/["«»]/g, "").trim())
      .filter((l) => l.length >= 6)
      .slice(0, 3)
      .map((l) => l.slice(0, 160));
  } catch {
    return []; // без переписывания ищем по словам самого человека
  }
}

async function findBookPassages(recentUser: string, lastMessage: string): Promise<{ hasBooks: boolean; voices: Array<{ title: string; author: string; voice: string }>; sources: MentorBookSource[] }> {
  const prov = getBookProvider();
  if (!prov || (await prov.count()) === 0) return { hasBooks: false, voices: [], sources: [] };
  const [voices, rewritten] = await Promise.all([prov.voices(), rewriteQueries(recentUser)]);
  const queries: SearchQuery[] = [{ text: lastMessage, weight: 1 }, ...(recentUser !== lastMessage ? [{ text: recentUser, weight: 0.5 }] : []), ...rewritten.map((t) => ({ text: t, weight: 1 }))];
  const found = await prov.search(queries, 5);
  const sources: MentorBookSource[] = found.map((p, i) => ({ id: `К${i + 1}`, book: p.bookTitle, author: p.author, chapter: p.chapter, text: p.text.slice(0, BOOK_TEXT_MAX), excerpt: bestExcerpt(p.text, queries.map((q) => q.text)) }));
  return { hasBooks: true, voices, sources };
}

// Портрет автора: как он говорит с читателем и во что верит. Составляется один раз при загрузке книги, человек может поправить.
export async function bookVoice(title: string, author: string, sample: string): Promise<string> {
  if (!isAnyAiConfigured()) throw Object.assign(new Error("AI temporarily unavailable"), { code: "AI_NOT_CONFIGURED" });
  const out = await generateRouterOrSpecialistText({
    system: "Ты литературовед. Описываешь автора книги по фрагментам: кратко, точно, без выдумок.",
    prompt: `Книга «${title}»${author ? `, автор ${author}` : ""}. Фрагменты:\n${sample.slice(0, 6000)}\n\nОпиши в 100–150 словах: 1) характер и манеру автора, как он говорит с читателем; 2) его главные идеи и ценности, 5–7 пунктов в одной строке через точку с запятой. Опирайся только на фрагменты. Биографию и факты, которых нет во фрагментах, не добавляй.`,
    maxTokens: 400,
  });
  return out.trim().slice(0, 1200);
}
