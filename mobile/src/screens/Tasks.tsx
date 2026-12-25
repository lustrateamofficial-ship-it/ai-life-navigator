import { toast } from "../../phone/feedback";
import { SwipeRow } from "../components/SwipeRow";
import { AutoTextarea } from "../components/AutoTextarea";
import { WhenSheet } from "../components/WhenSheet";
import { Reminders } from "./Reminders";
import { confirmDelete } from "../utils/format";
import { IconBell, IconClose, IconEdit, IconUndo } from "../components/Icons";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { hapticImpact, hapticNotification } from "../platform/sdk";
import { celebrateIfDayDone } from "../../phone/celebrate";
import { keyOf, parseTaskText } from "../../phone/taskParse";
import { dateKey, dayHeading, deadlineOf, groupTasks, REPEAT_LABEL, whenLabel, type TaskLike, type When } from "../../phone/taskGroups";

interface Task extends TaskLike {
  priority: string;
  recurrence?: string | null;
  remindActive?: boolean;
}

const fmtDone = (iso: string) => new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

// Местное «дата + время» в момент UTC для напоминания.
const remindIso = (date: string, time: string) => new Date(`${date}T${time}:00`).toISOString();
const timeOf = (iso?: string | null) => (iso ? hhmm(iso) : null);

function whenOfTask(t: Task): When {
  return { date: dateKey(t.deadline) || null, time: timeOf(t.remindAt), repeat: t.recurrence ?? null, someday: t.status === "postponed" && !t.deadline };
}

// Поля для сохранения: срок, напоминание, повтор и статус «когда-нибудь» из выбранного срока.
function payloadOf(w: When, today: string) {
  if (w.someday) return { deadline: null, remindAt: null, recurrence: null, status: "postponed" as const };
  const date = w.date ?? today;
  return { deadline: deadlineOf(date), remindAt: w.time ? remindIso(date, w.time) : null, recurrence: w.repeat, status: "todo" as const };
}

type Tab = "today" | "soon" | "someday" | "journal";

export function Tasks({ embedded = false, autoAdd = false }: { embedded?: boolean; autoAdd?: boolean } = {}) {
  const [tab, setTab] = useState<Tab>("today");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [input, setInput] = useState("");
  const [override, setOverride] = useState<Partial<When>>({});
  const [sheet, setSheet] = useState<"new" | string | null>(null); // "new" или id править задачу
  const [adding, setAdding] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [showDoneToday, setShowDoneToday] = useState(false);
  const [journalMax, setJournalMax] = useState(30);
  const [swipeUsed, setSwipeUsed] = useState(() => {
    try {
      return localStorage.getItem("navigator:swipe-used") === "1";
    } catch {
      return false;
    }
  });
  function markSwipeUsed() {
    setSwipeUsed(true);
    try {
      localStorage.setItem("navigator:swipe-used", "1");
    } catch {
      /* подсказка просто покажется снова */
    }
  }

  const todayKey = keyOf(new Date());
  async function load() {
    setTasks(await api.get<Task[]>("/tasks?range=all"));
  }
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const groups = useMemo(() => groupTasks(tasks, todayKey), [tasks, todayKey]);
  const counts = {
    today: groups.overdue.length + groups.today.length + groups.undated.length,
    soon: groups.soon.reduce((a, g) => a + g.tasks.length, 0) + groups.later.length,
    someday: groups.someday.length,
  };

  // Что получится при добавлении: распознанное из текста, поверх него выбранное руками.
  const parsed = useMemo(() => parseTaskText(input, new Date()), [input]);
  const when: When = useMemo(() => {
    const base: When = { date: parsed.date, time: parsed.time, repeat: parsed.repeat, someday: parsed.someday };
    const o = { ...base, ...override };
    if (!o.someday && !o.date) o.date = todayKey; // без слов о сроке задача идёт на сегодня
    return o;
  }, [parsed, override, todayKey]);

  async function toggle(task: Task) {
    if (togglingId) return; // защита от двойного тапа на медленной сети
    setTogglingId(task.id);
    try {
      await api.put(`/tasks/${task.id}`, { status: task.status === "done" ? "todo" : "done" });
      hapticImpact("light");
      toast(task.status === "done" ? "Задача возвращена в работу" : "Задача выполнена");
      await load();
      if (task.status !== "done") void celebrateIfDayDone();
    } finally {
      setTogglingId(null);
    }
  }

  async function quickAdd() {
    if (!input.trim() || adding) return;
    setAdding(true);
    try {
      const p = payloadOf(when, todayKey);
      await api.post("/tasks", {
        title: parsed.title,
        ...(p.deadline ? { deadline: p.deadline } : {}),
        ...(p.remindAt ? { remindAt: p.remindAt } : {}),
        ...(p.recurrence ? { recurrence: p.recurrence } : {}),
        // «Когда-нибудь»: задача без срока создаётся отложенной, поэтому в «Сегодня» не попадает
        ...(p.status === "postponed" ? { status: "postponed" } : {}),
      });
      hapticNotification("success");
      toast(p.remindAt ? "Задача добавлена, напомню вовремя" : "Задача добавлена");
      setInput("");
      setOverride({});
      setTab(when.someday ? "someday" : when.date && when.date !== todayKey ? "soon" : "today");
      await load();
    } finally {
      setAdding(false);
    }
  }

  // Правка задачи: название и срок (одним окном «Когда»).
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editWhen, setEditWhen] = useState<When>({ date: null, time: null, repeat: null, someday: false });
  const [saving, setSaving] = useState(false);

  function startEdit(task: Task) {
    setEditingId(task.id);
    setEditText(task.title);
    setEditWhen(whenOfTask(task));
  }

  async function saveEdit(id: string) {
    const title = editText.trim();
    if (!title || saving) return;
    setSaving(true);
    try {
      await api.put(`/tasks/${id}`, { title, ...payloadOf(editWhen.date || editWhen.someday ? editWhen : { ...editWhen, date: todayKey }, todayKey) });
      hapticNotification("success");
      toast("Изменения сохранены");
      setEditingId(null);
      await load();
    } catch {
      /* не сохранилось: окно правки остаётся открытым, можно повторить */
    } finally {
      setSaving(false);
    }
  }

  async function removeTask(id: string) {
    if (!confirmDelete("Удалить эту задачу?", true)) return;
    try {
      await api.delete(`/tasks/${id}`);
      hapticImpact("medium");
      await load();
    } catch {
      /* задача осталась в списке: можно повторить */
    }
  }

  function row(task: Task, opts: { overdue?: boolean } = {}) {
    if (editingId === task.id) {
      return (
        <div className="task-edit" key={task.id}>
          <AutoTextarea
            aria-label="Название задачи"
            minRows={2}
            autoFocus
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setEditingId(null)}
          />
          <button className="when-btn" onClick={() => setSheet(task.id)} aria-label="Изменить срок">
            <span className="small">Когда</span>
            <b>{whenLabel(editWhen, todayKey)}</b>
          </button>
          <div className="actions">
            <button className="secondary" onClick={() => setEditingId(null)}>
              Отмена
            </button>
            <button className="primary" onClick={() => saveEdit(task.id)} disabled={saving || !editText.trim()}>
              {saving ? "..." : "Сохранить"}
            </button>
          </div>
        </div>
      );
    }
    return (
      <SwipeRow
        key={task.id}
        disabled={togglingId === task.id}
        rightLabel={task.status === "done" ? "Вернуть" : "Выполнено"}
        leftLabel="Удалить"
        onRight={() => toggle(task)}
        onLeft={() => removeTask(task.id)}
        onUsed={markSwipeUsed}
      >
        {task.status === "done" ? (
          <>
            <span className="done-mark" aria-hidden="true" />
            <span className="task-main done-text">
              <span className="task-title">{task.title}</span>
              {task.completedAt && <span className="small">Выполнено {fmtDone(task.completedAt)}</span>}
            </span>
            <button className="undo-btn" onClick={() => toggle(task)} disabled={togglingId === task.id} aria-label={`Вернуть в работу: ${task.title}`}>
              <IconUndo />
              Вернуть
            </button>
          </>
        ) : (
          <>
            <button className="checkbox" onClick={() => toggle(task)} disabled={togglingId === task.id} aria-label="отметить выполненной" />
            <span className="task-main">
              <span className="task-title">{task.title}</span>
              {(opts.overdue || task.remindAt || task.recurrence) && (
                <span className="task-meta">
                  {opts.overdue && task.deadline && <span className="meta-chip overdue">просрочено · {dateKey(task.deadline).split("-").reverse().slice(0, 2).join(".")}</span>}
                  {task.remindAt && (
                    <span className={`meta-chip bell ${task.remindActive ? "" : "past"}`}>
                      <IconBell />
                      {hhmm(task.remindAt)}
                    </span>
                  )}
                  {task.recurrence && <span className="meta-chip">{REPEAT_LABEL[task.recurrence] ?? task.recurrence}</span>}
                </span>
              )}
            </span>
            <button className="icon-btn" aria-label="изменить" onClick={() => startEdit(task)}>
              <IconEdit />
            </button>
            <button className="icon-btn" aria-label="удалить" onClick={() => removeTask(task.id)}>
              <IconClose />
            </button>
          </>
        )}
      </SwipeRow>
    );
  }

  const section = (title: string, list: Task[], opts: { overdue?: boolean } = {}) =>
    list.length > 0 && (
      <div className="card task-section" key={title}>
        <h4 className={`task-section-title ${opts.overdue ? "overdue" : ""}`}>{title}</h4>
        {list.map((t) => row(t, opts))}
      </div>
    );

  const empty = (text: string) => (
    <div className="card">
      <p className="empty">{text}</p>
    </div>
  );

  const sheetValue: When = sheet === "new" ? when : editWhen;
  const sheetChange = (w: When) => (sheet === "new" ? setOverride({ date: w.date, time: w.time, repeat: w.repeat, someday: w.someday }) : setEditWhen(w));

  return (
    <div className={embedded ? undefined : "screen"}>
      {!embedded && (
        <header className="page-header">
          <h2>Задачи</h2>
        </header>
      )}

      <div className="card add-task">
        <div className="field-row">
          <input
            aria-label="Новая задача"
            autoFocus={autoAdd}
            placeholder="Новая задача"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && quickAdd()}
          />
          <button className="primary" onClick={quickAdd} disabled={adding}>
            {adding ? "..." : "Добавить"}
          </button>
        </div>
        <button className="when-btn" onClick={() => setSheet("new")} aria-label="Выбрать срок">
          <span className="small">Когда</span>
          <b>{whenLabel(when, todayKey)}</b>
        </button>
        {!input && <p className="small add-hint">Можно писать словами: «позвонить маме завтра в 18:00» или «зарядка каждый день».</p>}
      </div>

      <div className="chips" role="group" aria-label="Списки задач">
        <button className="chip" aria-pressed={tab === "today"} onClick={() => setTab("today")}>
          Сегодня{counts.today ? ` · ${counts.today}` : ""}
        </button>
        <button className="chip" aria-pressed={tab === "soon"} onClick={() => setTab("soon")}>
          Скоро{counts.soon ? ` · ${counts.soon}` : ""}
        </button>
        <button className="chip" aria-pressed={tab === "someday"} onClick={() => setTab("someday")}>
          Когда-нибудь{counts.someday ? ` · ${counts.someday}` : ""}
        </button>
      </div>

      {tab === "today" && (
        <>
          {section("Просрочено", groups.overdue, { overdue: true })}
          {section("Сегодня", groups.today)}
          {section("Без срока", groups.undated)}
          {counts.today === 0 && empty("На сегодня задач нет. Хороший повод выдохнуть или добавить что-то выше.")}
          {groups.doneToday.length > 0 && (
            <div className="card task-section">
              <button className="task-section-toggle" onClick={() => setShowDoneToday((v) => !v)} aria-expanded={showDoneToday}>
                Выполнено сегодня · {groups.doneToday.length} <span aria-hidden="true">{showDoneToday ? "▴" : "▾"}</span>
              </button>
              {showDoneToday && groups.doneToday.map((t) => row(t))}
            </div>
          )}
        </>
      )}

      {tab === "soon" && (
        <>
          {groups.soon.map((g) => section(dayHeading(g.key, todayKey), g.tasks))}
          {section("Позже", groups.later)}
          {counts.soon === 0 && empty("На ближайшую неделю ничего не запланировано. Напиши, например: «врач в пятницу в 10:00».")}
        </>
      )}

      {tab === "someday" && (
        <>
          {section("Когда-нибудь", groups.someday)}
          {counts.someday === 0 && empty("Здесь живут дела без срока: «выучить гитару», «съездить на море». Выбери при добавлении «Когда-нибудь».")}
        </>
      )}

      {tab === "journal" && (
        <div className="card task-section">
          <h4 className="task-section-title">Журнал: выполненное</h4>
          {groups.done.length === 0 && <p className="empty">Выполненных задач пока нет.</p>}
          {groups.done.slice(0, journalMax).map((t) => row(t))}
          {groups.done.length > journalMax && (
            <button className="secondary" onClick={() => setJournalMax((n) => n + 30)}>
              Показать ещё
            </button>
          )}
        </div>
      )}

      {tab !== "journal" && tasks.some((t) => t.status !== "done") && !swipeUsed && <p className="small swipe-hint">Смахни задачу вправо, чтобы выполнить, или влево, чтобы удалить.</p>}
      <button className="link-btn journal-link" onClick={() => setTab(tab === "journal" ? "today" : "journal")}>
        {tab === "journal" ? "← К задачам" : `Журнал выполненного${groups.done.length ? ` · ${groups.done.length}` : ""}`}
      </button>

      {sheet && <WhenSheet title={sheet === "new" ? "Когда сделать" : "Срок задачи"} value={sheetValue} onChange={sheetChange} onClose={() => setSheet(null)} />}

      {/* Напоминания, созданные раньше отдельно от задач: остаются здесь, пока их не удалят. Новые создаются из задачи. */}
      <Reminders embedded legacyOnly />
    </div>
  );
}
