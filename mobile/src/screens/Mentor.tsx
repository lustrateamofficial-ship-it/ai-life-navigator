import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { isAnyAiConfigured } from "../../shim/env";
import { toast } from "../../phone/feedback";
import { dayKey } from "../../phone/dayKey";
import {
  MENTOR_DAILY_LIMIT,
  STARTERS,
  clearChat,
  greetingText,
  habitGapDays,
  newId,
  noteQuestion,
  questionsLeft,
  readChat,
  readMentorTheme,
  writeMentorTheme,
  type MentorTheme,
  writeChat,
  type ChatMsg,
  type MentorBookCard,
  type MentorSourceCard,
} from "../../phone/mentor";
import { SageFace, SageScene } from "../components/SageView";
import type { SageState } from "../components/mentorScene";

interface TaskRow {
  id: string;
  status: string;
  deadline: string | null;
  completedAt: string | null;
}
interface HabitRow {
  title: string;
  status: string;
  startedAt: string | null;
  logs: Array<{ date: string; completed: boolean }>;
}
interface MentorDto {
  reply: string;
  step: string | null;
  sources: MentorSourceCard[];
  books?: MentorBookCard[];
  crisis?: boolean;
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

// Текст «печатается»: пока идут буквы, рот у мудреца двигается.
function useTypewriter(text: string, run: boolean, cps = 34): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!run) return;
    if (reducedMotion()) {
      setN(text.length);
      return;
    }
    setN(0);
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const k = Math.min(text.length, Math.floor(((performance.now() - t0) / 1000) * cps));
      setN(k);
      if (k >= text.length) window.clearInterval(id);
    }, 50);
    return () => window.clearInterval(id);
  }, [text, run, cps]);
  return n;
}

async function loadGreeting(): Promise<string> {
  const now = new Date();
  const today = dayKey(now);
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  let doneToday = 0;
  let open = 0;
  let overdue = 0;
  let missedHabits: Array<{ title: string; days: number }> = [];
  try {
    const tasks = await api.get<TaskRow[]>("/tasks?range=all");
    for (const t of tasks) {
      if (t.status === "done") {
        if (t.completedAt && dayKey(new Date(t.completedAt)) === today) doneToday++;
      } else if (t.status !== "cancelled") {
        open++;
        if (t.deadline && new Date(t.deadline).getTime() < startToday) overdue++;
      }
    }
  } catch {
    /* без задач приветствие проще, но работает */
  }
  try {
    const habits = await api.get<HabitRow[]>("/habits");
    missedHabits = habits
      .filter((h) => h.status === "active")
      .map((h) => ({
        title: h.title,
        days: habitGapDays(h.logs.filter((l) => l.completed).map((l) => String(l.date).slice(0, 10)), today, h.startedAt ? dayKey(new Date(h.startedAt)) : null),
      }))
      .filter((h) => h.days >= 2)
      .sort((a, b) => b.days - a.days);
  } catch {
    /* без привычек тоже можно */
  }
  return greetingText({ now, doneToday, open, overdue, missedHabits });
}

const LIMIT_TEXT = `На сегодня вопросов хватит: за день я отвечаю не больше ${MENTOR_DAILY_LIMIT}. Подумай над тем, что услышал, и сделай шаг. Завтра продолжим.`;

export function Mentor() {
  const [msgs, setMsgs] = useState<ChatMsg[]>(() => readChat());
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; needsKey?: boolean } | null>(null);
  const [typingId, setTypingId] = useState<string | null>(null);
  // Мудрец «пишет кистью»: когда записывает шаг на сегодня (после ответа и при нажатии «В задачи»).
  const [writing, setWriting] = useState(false);
  const writeTimer = useRef(0);
  const startWriting = useCallback((ms: number) => {
    setWriting(true);
    window.clearTimeout(writeTimer.current);
    writeTimer.current = window.setTimeout(() => setWriting(false), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(writeTimer.current), []);
  const [confirmClear, setConfirmClear] = useState(false);
  const [left, setLeft] = useState(() => questionsLeft());
  const endRef = useRef<HTMLDivElement>(null);

  const inHall = msgs.length === 0;

  // Тема вкладки (тёмная или светлая) красит и фон страницы, и нижнее меню.
  const [theme, setTheme] = useState<MentorTheme>(() => readMentorTheme());
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    document.body.classList.add(`mt-${theme}`);
    return () => document.body.classList.remove(`mt-${theme}`);
  }, [theme]);
  const pickTheme = (t: MentorTheme) => {
    setTheme(t);
    writeMentorTheme(t);
  };

  // ----- зал: приветствие -----
  const [greeting, setGreeting] = useState<string | null>(null);
  const [phase, setPhase] = useState<"read" | "notice" | "talk">(reducedMotion() ? "talk" : "read");
  useEffect(() => {
    if (!inHall) return;
    let alive = true;
    void loadGreeting().then((g) => alive && setGreeting(g));
    return () => {
      alive = false;
    };
  }, [inHall]);
  useEffect(() => {
    if (!inHall || phase === "talk") return;
    const t = window.setTimeout(() => setPhase(phase === "read" ? "notice" : "talk"), phase === "read" ? 900 : 700);
    return () => window.clearTimeout(t);
  }, [inHall, phase]);
  const greetN = useTypewriter(greeting ?? "", inHall && phase === "talk" && greeting !== null);
  const greetDone = greeting !== null && greetN >= greeting.length;

  // ----- чат -----
  const lastAi = [...msgs].reverse().find((m) => m.role === "assistant");
  const typingMsg = typingId ? msgs.find((m) => m.id === typingId) : undefined;
  // Длинный ответ печатается быстрее, чтобы не ждать больше пяти секунд.
  const typedN = useTypewriter(typingMsg?.content ?? "", Boolean(typingMsg), Math.max(44, (typingMsg?.content.length ?? 0) / 5));
  useEffect(() => {
    if (typingMsg && typedN >= typingMsg.content.length) {
      setTypingId(null);
      if (typingMsg.step) startWriting(2400);
    }
  }, [typingMsg, typedN, startWriting]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [msgs.length, busy, error, typedN]);

  const persist = useCallback((list: ChatMsg[]) => {
    setMsgs(list);
    writeChat(list);
  }, []);

  const ask = useCallback(
    async (list: ChatMsg[]) => {
      setError(null);
      if (questionsLeft() <= 0) {
        setError({ text: LIMIT_TEXT });
        return;
      }
      if (!isAnyAiConfigured()) {
        setError({ text: "Мне нужен ИИ, чтобы отвечать. Добавь бесплатный ключ в Настройках, и мы поговорим.", needsKey: true });
        return;
      }
      setBusy(true);
      try {
        const r = await api.post<MentorDto>("/ai/mentor", { messages: list.slice(-12).map((m) => ({ role: m.role, content: m.content })) });
        if (!r.crisis) noteQuestion();
        setLeft(questionsLeft());
        const ai: ChatMsg = { id: newId(), role: "assistant", content: r.reply, at: Date.now(), step: r.step, sources: r.sources, books: r.books ?? [], crisis: r.crisis === true };
        persist([...list, ai]);
        if (!r.crisis) setTypingId(ai.id); // слова поддержки показываются сразу, без «печати»
      } catch (e) {
        setError({ text: e instanceof ApiError && e.status === 503 ? "Сейчас не получается ответить: ИИ не отвечает. Попробуй через минуту." : "Не получилось ответить. Попробуй ещё раз." });
      } finally {
        setBusy(false);
      }
    },
    [persist]
  );

  const send = useCallback(
    (text: string) => {
      const t = text.trim();
      if (!t || busy) return;
      const user: ChatMsg = { id: newId(), role: "user", content: t.slice(0, 4000), at: Date.now() };
      const list = [...msgs, user];
      persist(list);
      setInput("");
      void ask(list);
    },
    [busy, msgs, persist, ask]
  );

  async function addStep(m: ChatMsg) {
    if (!m.step || m.stepAdded) return;
    const end = new Date();
    end.setHours(23, 59, 0, 0);
    try {
      await api.post("/tasks", { title: m.step, priority: "medium", estimatedDurationMin: 2, deadline: end.toISOString() });
      persist(msgs.map((x) => (x.id === m.id ? { ...x, stepAdded: true } : x)));
      toast("Шаг добавлен в задачи");
      startWriting(1800);
    } catch {
      toast("Не удалось добавить задачу");
    }
  }

  function newTalk() {
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 4000);
      return;
    }
    clearChat();
    setMsgs([]);
    setError(null);
    setTypingId(null);
    setConfirmClear(false);
    setPhase("talk");
  }

  const sageState: SageState = busy ? "think" : typingId ? "speak" : writing ? "write" : "meditate";

  // =============== ЗАЛ ===============
  if (inHall) {
    const hallState: SageState = phase === "read" ? "read" : phase === "notice" ? "notice" : greeting !== null && !greetDone ? "speak" : "meditate";
    return (
      <div className="mentor-root" data-mt={theme}>
      <div className="mentor-hall" id="mentor-hall">
        <PencilButton onClick={() => setMenu(true)} />
        <div className="hall-scene">
          <SageScene state={hallState} />
          <div className="hall-fade" />
          <h1 className="hall-title">Наставник</h1>
        </div>
        <div className="hall-say" aria-live="polite">
          <small>Читаю твою ситуацию</small>
          <span className="sr-only">{greeting ?? ""}</span>
          <span aria-hidden="true">{greeting === null ? "…" : greeting.slice(0, greetN)}</span>
        </div>
        <div className="hall-chips" style={{ opacity: greetDone ? 1 : 0.35 }}>
          {STARTERS.map((s) => (
            <button key={s.label} className={`hall-chip ${s.main ? "main" : ""}`} onClick={() => send(s.text)} disabled={busy}>
              {s.label}
            </button>
          ))}
        </div>
        {error && <MentorError error={error} />}
        <Composer input={input} setInput={setInput} send={send} busy={busy} dark />
        <p className="hall-note">
          Наставник не психотерапевт. Разговор хранится только на телефоне.{" "}
          <Link to="/mentor/knowledge">Что он знает обо мне</Link>
        </p>
      </div>
      {menu && <MentorMenu theme={theme} pickTheme={pickTheme} close={() => setMenu(false)} hasChat={false} onClear={newTalk} confirmClear={confirmClear} />}
      </div>
    );
  }

  // =============== РАЗГОВОР ===============
  return (
    <div className="mentor-root" data-mt={theme}>
    <div className="mentor-chat" id="mentor-chat">
      <header className="mentor-top">
        <div className="mentor-avatar">
          <SageFace state={sageState} />
        </div>
        <div className="mentor-who">
          <h2>Наставник</h2>
          <p>{busy ? "думает…" : writing ? "записывает шаг…" : left <= 5 ? `осталось вопросов сегодня: ${left}` : "строгий, но справедливый"}</p>
        </div>
        <PencilButton onClick={() => setMenu(true)} />
      </header>
      <div className="mentor-msgs" role="log" aria-live="polite">
        {msgs.map((m) => {
          const typing = m.id === typingId;
          const text = typing ? m.content.slice(0, typedN) : m.content;
          return (
            <div key={m.id} className={`mm ${m.role === "user" ? "me" : "ai"}`}>
              {text}
              {m.role === "assistant" && !typing && (
                <>
                  {m.sources?.map((s) => (
                    <span key={s.id} className="mm-src">
                      <b>Из твоей записи · {s.date}</b>«{s.text.length > 160 ? s.text.slice(0, 160) + "…" : s.text}»
                    </span>
                  ))}
                  {m.books?.map((b) => (
                    <span key={b.id} className="mm-src mm-book">
                      <b>
                        {b.author ? `${b.author}, ` : ""}«{b.book}», {b.chapter}
                      </b>
                      «{b.text.length > 200 ? b.text.slice(0, 200).replace(/\s+\S*$/, "") + "…" : b.text}»
                    </span>
                  ))}
                  {m.step && (
                    <div className="mm-step">
                      <b>Шаг на сегодня · 2 минуты</b>
                      {m.step}
                      <br />
                      <button className="mm-step-btn" onClick={() => void addStep(m)} disabled={m.stepAdded}>
                        {m.stepAdded ? "Добавлено" : "В задачи"}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
        {busy && <div className="mm ai mm-think" aria-label="Наставник думает">Думаю над твоими словами…</div>}
        {error && <MentorError error={error} onRetry={error.needsKey || questionsLeft() <= 0 ? undefined : () => void ask(msgs)} />}
        <div ref={endRef} />
      </div>
      <Composer input={input} setInput={setInput} send={send} busy={busy || Boolean(typingId && lastAi)} />
    </div>
    {menu && <MentorMenu theme={theme} pickTheme={pickTheme} close={() => { setMenu(false); setConfirmClear(false); }} hasChat onClear={() => { if (confirmClear) setMenu(false); newTalk(); }} confirmClear={confirmClear} />}
    </div>
  );
}

function PencilButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="mentor-pencil" onClick={onClick} aria-label="Знания и настройки наставника" aria-haspopup="dialog">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 20l4-1 11-11-3-3L5 16l-1 4z" />
        <path d="M14 6l3 3" />
      </svg>
    </button>
  );
}

// Шторка карандаша: вся информация о том, что знает наставник, тема и новый разговор.
function MentorMenu({ theme, pickTheme, close, hasChat, onClear, confirmClear }: { theme: MentorTheme; pickTheme: (t: MentorTheme) => void; close: () => void; hasChat: boolean; onClear: () => void; confirmClear: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);
  return (
    <div className="mentor-menu-wrap" onClick={close}>
      <div className="mentor-menu" role="dialog" aria-modal="true" aria-label="Наставник: знания и настройки" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h3>Наставник</h3>
        <Link className="mm-row" to="/mentor/knowledge" onClick={close}>
          <span>
            Вся информация
            <small>Что наставник знает обо мне, мои книги и поиск по ним</small>
          </span>
        </Link>
        <div className="mm-label">Тема</div>
        <div className="mm-seg" role="group" aria-label="Тема наставника">
          <button aria-pressed={theme === "dark"} onClick={() => pickTheme("dark")}>Тёмная</button>
          <button aria-pressed={theme === "light"} onClick={() => pickTheme("light")}>Светлая</button>
        </div>
        {hasChat && (
          <button className="mm-row" onClick={onClear}>
            <span>
              {confirmClear ? "Точно начать заново?" : "Начать новый разговор"}
              <small>{confirmClear ? "Нажми ещё раз: переписка с наставником сотрётся" : "Переписка сотрётся, знания о тебе и книги останутся"}</small>
            </span>
          </button>
        )}
        <Link className="mm-row" to="/settings" onClick={close}>
          <span>
            Ключ ИИ и другие настройки
            <small>Откроются общие настройки приложения</small>
          </span>
        </Link>
      </div>
    </div>
  );
}

function MentorError({ error, onRetry }: { error: { text: string; needsKey?: boolean }; onRetry?: () => void }) {
  return (
    <div className="mm ai mm-error" role="alert">
      {error.text}
      {error.needsKey && (
        <>
          <br />
          <Link to="/settings" className="mm-step-btn">Открыть настройки</Link>
        </>
      )}
      {onRetry && (
        <>
          <br />
          <button className="mm-step-btn" onClick={onRetry}>Повторить</button>
        </>
      )}
    </div>
  );
}

function Composer({ input, setInput, send, busy, dark = false }: { input: string; setInput: (v: string) => void; send: (t: string) => void; busy: boolean; dark?: boolean }) {
  return (
    <form
      className={`mentor-input ${dark ? "dark" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        send(input);
      }}
    >
      <input
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={dark ? "Напиши наставнику…" : "Ответить…"}
        aria-label="Сообщение наставнику"
        maxLength={4000}
        enterKeyHint="send"
      />
      <button type="submit" aria-label="Отправить" disabled={busy || !input.trim()}>
        ↑
      </button>
    </form>
  );
}
