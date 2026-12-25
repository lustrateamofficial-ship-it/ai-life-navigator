import { useMemo, useState } from "react";
import { api, ApiError } from "../api/client";
import { isAnyAiConfigured } from "../../shim/env";
import { toast } from "../../phone/feedback";
import { checkDay, normTime, type DayNote } from "../../../backend/src/services/ai/scheduleCore";
import { DAY_FULL, DAY_SHORT, WEEK_ORDER, copyDay, dayItems, readSchedule, scheduleCount, setDay, withIds, writeSchedule, type SchedItem, type WeekItem, type WeekSchedule } from "../../phone/weekSchedule";

interface AiDto {
  items?: SchedItem[];
  notes: string[];
  suggest: SchedItem[];
  checks: DayNote[];
}

const range = (i: { time: string; end: string | null }) => (i.end ? `${i.time}–${i.end}` : i.time);

export function WeekSchedule() {
  const [sched, setSched] = useState<WeekSchedule>(() => readSchedule());
  const [dow, setDow] = useState(() => new Date().getDay());
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<null | "build" | "review">(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ dow: number; add: boolean; data: AiDto } | null>(null);
  const [advice, setAdvice] = useState<{ dow: number; data: AiDto } | null>(null);
  const [copyTo, setCopyTo] = useState<number[] | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ time: "", title: "" });
  const [addTime, setAddTime] = useState("");
  const [addTitle, setAddTitle] = useState("");

  const today = new Date().getDay();
  const items = dayItems(sched, dow);
  const nextItems = dayItems(sched, (dow + 1) % 7);
  const checks = useMemo(() => checkDay(items, nextItems), [items, nextItems]);

  function save(next: WeekSchedule) {
    setSched(next);
    writeSchedule(next);
  }
  const replaceItems = (list: SchedItem[]) => save(setDay(sched, dow, list));

  function pickDay(d: number) {
    setDow(d);
    setPreview(null);
    setAdvice(null);
    setCopyTo(null);
    setEditId(null);
    setError(null);
  }

  async function call(body: object): Promise<AiDto | null> {
    setError(null);
    if (!isAnyAiConfigured()) {
      setError("Мне нужен ИИ. Добавь бесплатный ключ в Настройках.");
      return null;
    }
    try {
      return await api.post<AiDto>("/ai/schedule", body);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 503 ? "ИИ сейчас не отвечает. Попробуй через минуту." : "Не получилось. Попробуй ещё раз.");
      return null;
    }
  }

  async function build(add: boolean) {
    if (!text.trim()) return;
    setBusy("build");
    setAdvice(null);
    const data = await call({ mode: "build", day: dow, text, add, items });
    setBusy(null);
    if (!data) return;
    if (!data.items?.length) {
      setError("Не нашёл в тексте дел со временем. Напиши, например: «встаю в 7, завтрак в 8, на работу к 9».");
      return;
    }
    setPreview({ dow, add, data });
  }

  async function review() {
    setBusy("review");
    setPreview(null);
    const data = await call({ mode: "review", day: dow, items, nextDay: nextItems });
    setBusy(null);
    if (data) setAdvice({ dow, data });
  }

  function apply() {
    if (!preview) return;
    save(setDay(sched, preview.dow, preview.data.items ?? []));
    setPreview(null);
    setText("");
    toast("День обновлён");
  }

  function addSuggested(s: SchedItem) {
    replaceItems([...items, s]);
    setAdvice((a) => (a ? { ...a, data: { ...a.data, suggest: a.data.suggest.filter((x) => x !== s) } } : a));
  }

  function manualAdd() {
    const time = normTime(addTime);
    if (!time || !addTitle.trim()) {
      setError("Укажи время (например 07:30) и название.");
      return;
    }
    setError(null);
    replaceItems([...items, { time, end: null, title: addTitle, remind: true }]);
    setAddTime("");
    setAddTitle("");
  }

  function startEdit(i: WeekItem) {
    setEditId(i.id);
    setDraft({ time: i.time, title: i.title });
  }
  function saveEdit(i: WeekItem) {
    const time = normTime(draft.time);
    if (!time || !draft.title.trim()) {
      setError("Укажи время и название.");
      return;
    }
    setError(null);
    replaceItems(items.map((x) => (x.id === i.id ? { ...x, time, title: draft.title } : x)));
    setEditId(null);
  }

  function doCopy() {
    if (!copyTo?.length) return;
    save(copyDay(sched, dow, copyTo));
    toast(`Скопировано: ${copyTo.length} дн.`);
    setCopyTo(null);
  }

  const noteClass = (n: DayNote) => (n.level === "warn" ? "sched-note warn" : "sched-note");

  return (
    <div className="week-sched">
      <div className="day-chips" role="group" aria-label="День недели">
        {WEEK_ORDER.map((d) => (
          <button key={d} className="chip" aria-pressed={dow === d} aria-label={`${DAY_SHORT[d]}${d === today ? ", сегодня" : ""}${dayItems(sched, d).length ? "" : ", пусто"}`} onClick={() => pickDay(d)}>
            {DAY_SHORT[d]}
            {d === today && <span className="today-dot" aria-hidden="true" />}
          </button>
        ))}
      </div>

      <div className="card">
        <h3 className="sched-h">Расписание на {DAY_FULL[dow]}</h3>
        {items.length === 0 && <p className="small muted">Пока пусто. Опиши день словами ниже, ИИ разложит его по времени.</p>}
        <ul className="sched-list">
          {items.map((i) => (
            <li key={i.id} className="sched-row">
              {editId === i.id ? (
                <div className="sched-edit">
                  <input aria-label="Время дела" inputMode="numeric" value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} placeholder="07:30" />
                  <input aria-label="Название дела" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={80} />
                  <button className="primary" onClick={() => saveEdit(i)}>Сохранить</button>
                  <button className="secondary" onClick={() => setEditId(null)}>Отмена</button>
                </div>
              ) : (
                <>
                  <span className="sched-time">{range(i)}</span>
                  <span className="sched-title">{i.title}</span>
                  <button className="icon-btn" aria-pressed={i.remind} aria-label={`${i.remind ? "Выключить" : "Включить"} напоминание: ${i.title}`} onClick={() => replaceItems(items.map((x) => (x.id === i.id ? { ...x, remind: !x.remind } : x)))}>
                    {i.remind ? "🔔" : "🔕"}
                  </button>
                  <button className="icon-btn" aria-label={`Изменить: ${i.title}`} onClick={() => startEdit(i)}>✎</button>
                  <button className="icon-btn" aria-label={`Удалить: ${i.title}`} onClick={() => replaceItems(items.filter((x) => x.id !== i.id))}>✕</button>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="sched-add">
          <input aria-label="Время нового дела" inputMode="numeric" placeholder="07:30" value={addTime} onChange={(e) => setAddTime(e.target.value)} />
          <input aria-label="Новое дело" placeholder="Что делаешь" value={addTitle} maxLength={80} onChange={(e) => setAddTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && manualAdd()} />
          <button className="secondary" onClick={manualAdd}>Добавить</button>
        </div>
        {items.length > 0 && checks.length > 0 && (
          <div className="sched-checks" aria-label="Проверка дня">
            {checks.map((n, k) => (
              <p key={k} className={noteClass(n)}>{n.level === "warn" ? "⚠ " : "• "}{n.text}</p>
            ))}
          </div>
        )}
        {items.length > 0 && (
          <div className="sched-tools">
            {copyTo === null ? (
              <button className="secondary" onClick={() => setCopyTo([])}>Скопировать на другие дни</button>
            ) : (
              <div className="sched-copy">
                <p className="small muted">Выбери дни. Их прежнее расписание заменится.</p>
                <div className="day-chips">
                  {WEEK_ORDER.filter((d) => d !== dow).map((d) => (
                    <button key={d} className="chip" aria-pressed={copyTo.includes(d)} onClick={() => setCopyTo(copyTo.includes(d) ? copyTo.filter((x) => x !== d) : [...copyTo, d])}>{DAY_SHORT[d]}</button>
                  ))}
                  <button className="chip" onClick={() => setCopyTo((dow >= 1 && dow <= 5 ? [1, 2, 3, 4, 5] : [6, 0]).filter((d) => d !== dow))}>
                    {dow >= 1 && dow <= 5 ? "Все будни" : "Все выходные"}
                  </button>
                </div>
                <div className="row">
                  <button className="primary" disabled={!copyTo.length} onClick={doCopy}>Скопировать</button>
                  <button className="secondary" onClick={() => setCopyTo(null)}>Отмена</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="card">
        <h3 className="sched-h">Опиши день словами</h3>
        <textarea aria-label="Описание дня" rows={4} maxLength={2000} placeholder="Встаю в 7, завтрак в 8, на работу к 9, обед в 13:00, домой в 18, спать в 23" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row">
          <button className="primary" disabled={busy !== null || !text.trim()} onClick={() => void build(false)}>
            {busy === "build" ? "Думаю…" : items.length ? "Составить заново" : "Составить день"}
          </button>
          {items.length > 0 && (
            <button className="secondary" disabled={busy !== null || !text.trim()} onClick={() => void build(true)}>Дополнить день</button>
          )}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {preview && (
          <div className="sched-preview" aria-label="Что получилось">
            <p className="small muted">Вот что получилось для {DAY_FULL[preview.dow]}. {preview.add ? "Это старое и новое вместе." : "Это заменит текущий день."}</p>
            <ul className="sched-list">
              {(preview.data.items ?? []).map((i, k) => (
                <li key={k} className="sched-row"><span className="sched-time">{range(i)}</span><span className="sched-title">{i.title}</span></li>
              ))}
            </ul>
            {[...preview.data.notes, ...preview.data.checks.filter((c) => c.level === "warn").map((c) => c.text)].map((n, k) => (
              <p key={k} className="sched-note">• {n}</p>
            ))}
            <div className="row">
              <button className="primary" onClick={apply}>Применить</button>
              <button className="secondary" onClick={() => setPreview(null)}>Отмена</button>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h3 className="sched-h">Совет по дню</h3>
        <p className="small muted">ИИ посмотрит, всё ли ты успеваешь, и предложит, что добавить. Расписание сам не меняет.</p>
        <button className="secondary" disabled={busy !== null || items.length === 0} onClick={() => void review()}>
          {busy === "review" ? "Смотрю…" : "Дать совет"}
        </button>
        {advice && advice.dow === dow && (
          <div className="sched-advice" aria-label="Совет">
            {advice.data.notes.map((n, k) => (
              <p key={k} className="sched-note">• {n}</p>
            ))}
            {advice.data.suggest.length > 0 && <p className="small muted">Можно добавить:</p>}
            <div className="day-chips">
              {advice.data.suggest.map((s, k) => (
                <button key={k} className="chip" onClick={() => addSuggested(s)}>+ {range(s)} {s.title}</button>
              ))}
            </div>
          </div>
        )}
      </div>

      {scheduleCount(sched) > 0 && <p className="small muted">Напоминания приходят из этого расписания. Колокольчик у дела включает и выключает их.</p>}
    </div>
  );
}
