import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { isAnyAiConfigured } from "../../shim/env";
import { MENTOR_DAILY_LIMIT, plural, usedToday } from "../../phone/mentor";
import { deleteBook, listBooks, onBooksChanged, setVoice, vectorIds, type BookMeta } from "../../phone/bookStore";
import { indexState, onIndexState, semanticAvailable, startIndexing } from "../../phone/bookVectors";
import { importBook, importErrorText, makeVoice, type ImportStep } from "../../phone/bookImport";

interface MemoryItem {
  id: string;
  content: string;
}
interface MissionDto {
  whoToBecome?: string | null;
  whatToAchieve?: string | null;
  whyImportant?: string | null;
}

const STEP_TEXT: Record<ImportStep, string> = {
  read: "Открываю файл…",
  parse: "Читаю главы…",
  save: "Раскладываю по полкам…",
  voice: "Изучаю манеру автора…",
};

const COLORS = ["#c9ebd6", "#f6e4a8", "#dad4f4", "#f4d4cf", "#cfe4f4"];

// Что Наставник о тебе знает: миссия, принципы, записи и книги, которые ты ему дал.
export function MentorKnowledge() {
  const [principles, setPrinciples] = useState<MemoryItem[] | null>(null);
  const [mission, setMission] = useState<MissionDto | null>(null);
  const [books, setBooks] = useState<BookMeta[] | null>(null);
  const [step, setStep] = useState<ImportStep | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [busyVoice, setBusyVoice] = useState<string | null>(null);

  const [ix, setIx] = useState(indexState());
  const [vecCount, setVecCount] = useState(0);
  useEffect(() => onIndexState(() => setIx(indexState())), []);
  useEffect(() => {
    void vectorIds().then((s) => setVecCount(s.size)).catch(() => setVecCount(0));
  }, [books, ix.done, ix.running]);

  const reload = useCallback(() => {
    void listBooks().then(setBooks).catch(() => setBooks([]));
  }, []);

  useEffect(() => {
    void api.get<MemoryItem[]>("/memory?type=principle").then(setPrinciples).catch(() => setPrinciples([]));
    void api.get<MissionDto | null>("/mission").then(setMission).catch(() => setMission(null));
    reload();
    return onBooksChanged(reload);
  }, [reload]);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setNote(null);
    try {
      const { meta, voiceMade } = await importBook(file, setStep);
      setNote({ text: voiceMade ? `Готово: «${meta.title}». Наставник прочёл книгу и составил портрет автора.` : `Готово: «${meta.title}». Книга на полке. ${isAnyAiConfigured() ? "Портрет автора составить не вышло: можно повторить кнопкой ниже." : "Портрет автора составится, когда подключишь ИИ в Настройках."}` });
    } catch (err) {
      setNote({ text: importErrorText(err), bad: true });
    } finally {
      setStep(null);
    }
  }

  async function voiceNow(id: string) {
    setBusyVoice(id);
    try {
      const ok = await makeVoice(id);
      setNote(ok ? { text: "Портрет автора составлен." } : { text: "Не получилось составить портрет. Проверь ключ ИИ и попробуй ещё раз.", bad: true });
    } catch {
      setNote({ text: "Не получилось составить портрет. Попробуй позже.", bad: true });
    } finally {
      setBusyVoice(null);
    }
  }

  async function remove(id: string) {
    if (confirmDel !== id) {
      setConfirmDel(id);
      window.setTimeout(() => setConfirmDel((c) => (c === id ? null : c)), 4000);
      return;
    }
    await deleteBook(id);
    setConfirmDel(null);
  }

  const hasMission = Boolean(mission && (mission.whoToBecome || mission.whatToAchieve || mission.whyImportant));
  return (
    <div className="screen mentor-know">
      <Link className="back-link" to="/mentor">← К наставнику</Link>
      <h1>Знания наставника</h1>
      <p className="small">Всё, на что он опирается, когда отвечает. Книги и разговор хранятся на телефоне.</p>

      <h2 className="know-h">Книги</h2>
      <label className={step ? "file-btn busy" : "file-btn"}>
        {step ? STEP_TEXT[step] : "＋ Добавить книгу (EPUB)"}
        <input type="file" accept=".epub,application/epub+zip" onChange={onFile} disabled={Boolean(step)} />
      </label>
      {note && (
        <p className="small" role={note.bad ? "alert" : "status"} style={note.bad ? { color: "var(--red)" } : undefined}>
          {note.text}
        </p>
      )}
      {books?.map((b, i) => (
        <div key={b.id} className="card know-card book-card" style={{ background: COLORS[i % COLORS.length], color: "#111" }}>
          <div className="card-title">{b.title}</div>
          {b.author && <p className="book-author">{b.author}</p>}
          <p className="small">
            {b.chapters} {plural(b.chapters, ["раздел", "раздела", "разделов"])} · {b.passages} {plural(b.passages, ["отрывок", "отрывка", "отрывков"])}
          </p>
          {editing?.id === b.id ? (
            <>
              <textarea className="voice-edit" value={editing.text} onChange={(e) => setEditing({ id: b.id, text: e.target.value })} rows={6} aria-label="Портрет автора" />
              <button
                className="mm-step-btn"
                onClick={async () => {
                  await setVoice(b.id, editing.text.trim(), true);
                  setEditing(null);
                }}
              >
                Сохранить
              </button>{" "}
              <button className="mm-step-btn ghost" onClick={() => setEditing(null)}>Отмена</button>
            </>
          ) : b.voice ? (
            <>
              <p className="voice-text">{b.voice}</p>
              <button className="mm-step-btn ghost" onClick={() => setEditing({ id: b.id, text: b.voice })}>Поправить портрет</button>{" "}
            </>
          ) : (
            <button className="mm-step-btn" onClick={() => void voiceNow(b.id)} disabled={busyVoice === b.id}>
              {busyVoice === b.id ? "Изучаю…" : "Составить портрет автора"}
            </button>
          )}{" "}
          <button className="mm-step-btn ghost" onClick={() => void remove(b.id)} aria-label={`Убрать книгу ${b.title}`}>
            {confirmDel === b.id ? "Точно убрать?" : "Убрать"}
          </button>
        </div>
      ))}
      {books && books.length > 0 && <SemanticStatus total={books.reduce((a, b) => a + b.passages, 0)} have={vecCount} ix={ix} />}
      {books?.length === 0 && !step && <p className="small">Пока пусто. Загрузи первую книгу: Наставник прочтёт её и будет опираться на неё в советах и ссылаться на главы.</p>}
      <p className="small">Приложение хранит книгу на телефоне. В ИИ уходят только фрагменты для портрета автора и найденные под твой вопрос места, не вся книга. Книги с защитой от копирования (DRM) не открываются.</p>

      <h2 className="know-h">Обо мне</h2>
      <div className="card know-card" style={{ background: "#c9ebd6", color: "#111" }}>
        <div className="card-title">Моя миссия</div>
        <p>{hasMission ? `Заполнена${mission?.whoToBecome ? `. Кем хочу стать: ${mission.whoToBecome}` : "."}` : "Пока не заполнена. Чем яснее ты скажешь, кем хочешь стать, тем точнее будут советы."}</p>
        <Link className="primary-link" to="/mission">Открыть миссию</Link>
      </div>

      <div className="card know-card" style={{ background: "#f6e4a8", color: "#111" }}>
        <div className="card-title">Мои принципы</div>
        <p>{principles === null ? "…" : principles.length ? `${principles.length} в его памяти. Он держит их как рамку для тона и советов.` : "Пока нет. Они появляются из записей дневника."}</p>
      </div>

      <div className="card know-card" style={{ background: "#dad4f4", color: "#111" }}>
        <div className="card-title">Дневник, задачи и привычки</div>
        <p>Он читает записи за последние две недели и старые записи, близкие по теме разговора, а ещё твои открытые задачи и привычки. Чтобы ответить, приложение отправляет твоё сообщение и эти данные в тот ИИ-сервис, который подключён у тебя в Настройках.</p>
      </div>

      <p className="small">Сегодня вопросов: {usedToday()} из {MENTOR_DAILY_LIMIT}. Наставник не психотерапевт: если тебе тяжело, он подскажет, куда обратиться.</p>
    </div>
  );
}

// Состояние поиска по смыслу: сколько отрывков уже «понято» и что мешает продолжить.
function SemanticStatus({ total, have, ix }: { total: number; have: number; ix: ReturnType<typeof indexState> }) {
  if (!semanticAvailable()) {
    return <p className="small sem-status" role="status">Поиск по смыслу включится, когда в Настройках появится ключ Gemini. Пока Наставник ищет в книгах по словам.</p>;
  }
  const have2 = Math.min(have, total);
  const paused = ix.pausedUntil > Date.now();
  if (have2 >= total) return <p className="small sem-status" role="status">Поиск по смыслу готов: Наставник находит места в книгах, даже если в них нет твоих слов.</p>;
  const pct = total ? Math.round((have2 / total) * 100) : 0;
  return (
    <div className="sem-status" role="status">
      <p className="small">
        Учусь понимать книги по смыслу: {have2} из {total} отрывков ({pct}%). {ix.running ? "Работаю в фоне, пока приложение открыто." : paused ? ix.reason || "Пауза, продолжу позже." : ix.reason || "Остановлено."} Пока ищу по словам.
      </p>
      <div className="sem-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
      {!ix.running && (
        <button className="mm-step-btn ghost" onClick={() => void startIndexing(true)}>
          Продолжить сейчас
        </button>
      )}
    </div>
  );
}
