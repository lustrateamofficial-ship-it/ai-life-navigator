import { confirmDelete } from "../utils/format";
import { AutoTextarea } from "../components/AutoTextarea";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { TileEditPage, EditButton, useTiles } from "../components/TileEditPage";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { hapticImpact, hapticNotification } from "../platform/sdk";
import { JournalComposer } from "../components/JournalComposer";
import { IconClose, IconEdit } from "../components/Icons";
import { WeekSummaryCard } from "../components/WeekSummaryCard";
import { WeekDigest } from "../components/WeekDigest";
import { EntryToTasks } from "../components/EntryToTasks";
import { useAppearance } from "../useAppearance";

interface Principle {
  id: string;
  content: string;
}

interface JournalEntry {
  id: string;
  content: string;
  createdAt: string;
  extractedPrinciples: Principle[];
}

interface JournalPage {
  entries: JournalEntry[];
  hasMore: boolean;
  principles: Principle[];
}

type Period = "all" | "30" | "365";
const PERIODS: Array<{ id: Period; label: string }> = [
  { id: "all", label: "Всё время" },
  { id: "30", label: "30 дней" },
  { id: "365", label: "Год" },
];

function afterParam(period: Period): string | null {
  return period === "all" ? null : new Date(Date.now() - Number(period) * 86_400_000).toISOString();
}

// Подсвечивает найденные слова в тексте записи.
function highlight(text: string, q: string) {
  if (!q) return text;
  const re = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
  return text.split(re).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part));
}

const SEARCH_DELAY_MS = 350;
const MIN_QUERY = 2;

function dayLabel(iso: string) {
  return new Date(iso).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
}

// Дневник: свободные записи — мысли, планы, траты, качества, к которым хочешь стремиться.
// Записи листаются по дням («Показать ещё») и ищутся по словам.
export function Journal() {
  const [editing, setEditing] = useState(false);
  const [tiles] = useTiles("journal");
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [principles, setPrinciples] = useState<Principle[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [period, setPeriod] = useState<Period>("all");
  const { lite } = useAppearance();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestId = useRef(0); // чтобы ответ на устаревший поиск не затёр свежий
  const [historyOpen, setHistoryOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  function openSearch() {
    setHistoryOpen(true);
    window.setTimeout(() => {
      searchRef.current?.focus();
      searchRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 60);
  }

  const load = useCallback(async (q: string, per: Period = "all") => {
    const id = ++requestId.current;
    setLoading(true);
    setFailed(false);
    try {
      const params = new URLSearchParams({ limit: "30" });
      if (q) params.set("q", q);
      const after = afterParam(per);
      if (after) params.set("after", after);
      const page = await api.get<JournalPage>(`/journal?${params.toString()}`);
      if (id !== requestId.current) return;
      setEntries(page.entries);
      setHasMore(page.hasMore);
      if (!q && per === "all") setPrinciples(page.principles);
    } catch {
      if (id === requestId.current) setFailed(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  // Поиск с задержкой: запрос уходит, когда человек перестал печатать, а не на каждую букву.
  useEffect(() => {
    const trimmed = query.trim();
    const effective = trimmed.length >= MIN_QUERY ? trimmed : "";
    const t = setTimeout(() => setActiveQuery(effective), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    void load(activeQuery, period);
  }, [activeQuery, period, load]);

  async function showMore() {
    if (loadingMore || entries.length === 0) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ limit: "30", before: entries[entries.length - 1].createdAt });
      if (activeQuery) params.set("q", activeQuery);
      const after = afterParam(period);
      if (after) params.set("after", after);
      const page = await api.get<JournalPage>(`/journal?${params.toString()}`);
      setEntries((prev) => [...prev, ...page.entries]);
      setHasMore(page.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }

  async function removeEntry(id: string) {
    if (!confirmDelete("Удалить эту запись из дневника?", true)) return;
    if (busyId) return;
    setBusyId(id);
    try {
      await api.delete(`/journal/${id}`);
      hapticImpact("medium");
      await load(activeQuery, period);
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(entry: JournalEntry) {
    setEditingId(entry.id);
    setEditText(entry.content);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditText("");
  }

  // Правка текста НЕ перезапускает извлечение принципов (см. комментарий в
  // routes/journal.ts) — уже извлечённые принципы при редактировании записи остаются
  // как есть, их можно изменить/удалить отдельно на экране "Память".
  async function saveEdit(id: string) {
    if (!editText.trim() || busyId) return;
    setBusyId(id);
    try {
      await api.put(`/journal/${id}`, { content: editText });
      hapticNotification("success");
      setEditingId(null);
      await load(activeQuery, period);
    } finally {
      setBusyId(null);
    }
  }

  let lastDay = "";

  if (editing) return <TileEditPage screen="journal" onDone={() => setEditing(false)} />;

  const entryList = (
    <>
      {entries.map((entry) => {
        const label = dayLabel(entry.createdAt);
        const showDay = label !== lastDay;
        lastDay = label;
        return (
          <div key={entry.id}>
            {showDay && <h3 className="day-heading">{label}</h3>}
            <div className="entry-card">
              {editingId === entry.id ? (
                <>
                  <AutoTextarea minRows={5} aria-label="Текст записи" value={editText} onChange={(e) => setEditText(e.target.value)} style={{ marginBottom: 8 }} />
                  <div className="actions">
                    <button className="secondary" onClick={cancelEdit}>
                      Отмена
                    </button>
                    <button className="primary" onClick={() => saveEdit(entry.id)} disabled={busyId === entry.id}>
                      {busyId === entry.id ? "..." : "Сохранить"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <p className="entry-text" onClick={() => startEdit(entry)}>
                      {highlight(entry.content, activeQuery)}
                    </p>
                    <div style={{ display: "flex", flexShrink: 0 }}>
                      <button className="icon-btn" onClick={() => startEdit(entry)} aria-label="изменить запись">
                        <IconEdit />
                      </button>
                      <button className="icon-btn" onClick={() => removeEntry(entry.id)} disabled={busyId === entry.id} aria-label="удалить запись">
                        <IconClose />
                      </button>
                    </div>
                  </div>
                  <p style={{ marginTop: 8, fontSize: 12 }}>
                    {new Date(entry.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                  <EntryToTasks entryId={entry.id} />
                </>
              )}
            </div>
          </div>
        );
      })}
    </>
  );

  // Плитки экрана: показываются в порядке из настроек, выключенные пропускаются. Сами записи ниже есть всегда.
  const blocks: Record<string, JSX.Element | null> = {
    write: <JournalComposer onSaved={() => load(activeQuery, period)} />,
    week: (
      <details className="card fold">
        <summary>Итоги недели</summary>
        <div className="fold-body">
          {!lite && <WeekDigest />}
          <WeekSummaryCard />
        </div>
      </details>
    ),
    principles: (
      <details className="card fold principles-card">
        <summary>
          Мои принципы{principles.length > 0 ? ` (${principles.length})` : ""}
        </summary>
        <div className="fold-body">
          {principles.length > 0 ? (
            principles.map((p) => (
              <p key={p.id} className="principle">
                {p.content}
              </p>
            ))
          ) : (
            <p className="small">
              Пока пусто. Принципы появятся, когда приложение заметит повторяющиеся мысли в твоих записях. Свои можно добавить в разделе <Link to="/memory">«Память»</Link>.
            </p>
          )}
        </div>
      </details>
    ),
    history: (
      <details
        className="card fold history-card"
        id="journal-history"
        open={historyOpen || !!activeQuery}
        onToggle={(e) => setHistoryOpen((e.currentTarget as HTMLDetailsElement).open)}
      >
        <summary>
          История записей
          {entries.length > 0 && !activeQuery ? ` (${entries.length}${hasMore ? "+" : ""})` : ""}
        </summary>
        <div className="fold-body">
          <input
            ref={searchRef}
            type="search"
            aria-label="Поиск по дневнику"
            placeholder="Поиск по записям"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ marginBottom: 10 }}
          />
          <div className="chips" role="group" aria-label="Период">
            {PERIODS.map((p) => (
              <button key={p.id} className="chip" aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>
                {p.label}
              </button>
            ))}
          </div>
          {activeQuery && !loading && !failed && (
            <p className="small" role="status" style={{ marginBottom: 8 }}>
              Найдено записей: {entries.length}
              {hasMore ? " и больше" : ""}
            </p>
          )}
          {loading && entries.length === 0 && <p>Загрузка...</p>}
          {failed && (
            <div>
              <p>Не удалось загрузить записи. Проверь соединение.</p>
              <button className="secondary" style={{ marginTop: 10 }} onClick={() => load(activeQuery, period)}>
                Повторить
              </button>
            </div>
          )}
          {entryList}
          {!loading && !failed && entries.length === 0 && (
            <p className="empty">{activeQuery ? `Ничего не нашлось по запросу «${activeQuery}».${period !== "all" ? " Попробуй период «Всё время»." : ""}` : period !== "all" ? "За этот период записей нет." : "Пока пусто. Напиши первую запись выше."}</p>
          )}
          {hasMore && (
            <button className="secondary" style={{ width: "100%", marginTop: 10 }} onClick={showMore} disabled={loadingMore}>
              {loadingMore ? "Загружаю..." : "Показать ещё"}
            </button>
          )}
        </div>
      </details>
    ),
  };

  return (
    <div className="screen">
      <header className="page-header page-header-row">
        <div>
          <h2>Дневник</h2>
          <p>Пиши как в обычный дневник. ИИ предложит, что добавить в задачи и учёт, а ты подтвердишь.</p>
        </div>
        <div className="header-actions">
          <EditButton onClick={() => setEditing(true)} />
        </div>
      </header>

      <div className="journal-actions">
        <Link to="/portrait" className="jact portrait">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
          </svg>
          <span>
            <b>Портрет</b>
            <small>по дневнику</small>
          </span>
        </Link>
        <button className="jact search" onClick={openSearch}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <span>
            <b>Поиск</b>
            <small>по записям</small>
          </span>
        </button>
      </div>

      {tiles.map((id) => (
        <Fragment key={id}>{blocks[id]}</Fragment>
      ))}
    </div>
  );
}
