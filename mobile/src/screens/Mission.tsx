import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { hapticNotification } from "../platform/sdk";
import { AutoTextarea } from "../components/AutoTextarea";

const FIELDS = [
  { key: "desiredLife", label: "Какой жизнью я хочу жить?" },
  { key: "whatToAchieve", label: "Чего хочу добиться?" },
  { key: "whyImportant", label: "Почему это важно?" },
  { key: "whatToAvoid", label: "Чего хочу избежать?" },
  { key: "whoToBecome", label: "Каким человеком хочу стать?" },
  { key: "successDefinition", label: "Каким будет признак успеха?" },
] as const;

type Answers = Record<(typeof FIELDS)[number]["key"], string>;
const EMPTY: Answers = { desiredLife: "", whatToAchieve: "", whyImportant: "", whatToAvoid: "", whoToBecome: "", successDefinition: "" };

// Миссия — необязательный верхний уровень модели (Миссия → Цель → Этап → Задача): ИИ использует её как
// контекст. Раньше её можно было заполнить только при первом запуске, теперь её можно открыть и изменить в любой момент.
export function Mission() {
  const [answers, setAnswers] = useState<Answers>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [baseline, setBaseline] = useState(JSON.stringify(EMPTY)); // что сохранено сейчас: по нему видно, есть ли несохранённые правки

  useEffect(() => {
    api
      .get<Partial<Answers> | null>("/mission")
      .then((m) => {
        if (!m) return;
        const a = { ...EMPTY, ...Object.fromEntries(FIELDS.map((f) => [f.key, m[f.key] ?? ""])) } as Answers;
        setAnswers(a);
        setBaseline(JSON.stringify(a));
      })
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    if (saving) return;
    setSaving(true);
    setSaved(false);
    try {
      await api.put("/mission", answers);
      hapticNotification("success");
      setBaseline(JSON.stringify(answers));
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2600);
    } finally {
      setSaving(false);
    }
  }

  const dirty = JSON.stringify(answers) !== baseline;
  const filled = FIELDS.filter((f) => answers[f.key].trim()).length;

  return (
    <div className="screen">
      <Link className="back-link" to="/me">
        ← Я
      </Link>
      <header className="page-header">
        <h2>Моя миссия</h2>
        <p>Необязательно. Любой вопрос можно пропустить. Заполненное видит ИИ: оно учитывается при разборе записей и в советах, так что чем честнее ответы, тем точнее подсказки.</p>
      </header>

      {loading && <p>Загрузка...</p>}
      {!loading &&
        FIELDS.map((f) => (
          <div className="card" key={f.key}>
            <label className="card-title" htmlFor={`m-${f.key}`} style={{ display: "block" }}>
              {f.label}
            </label>
            <AutoTextarea id={`m-${f.key}`} minRows={3} value={answers[f.key]} onChange={(e) => (setSaved(false), setAnswers({ ...answers, [f.key]: e.target.value }))} />
          </div>
        ))}
      {!loading && (
        <div className={`save-bar ${saved ? "done" : dirty ? "dirty" : ""}`} role="status" aria-live="polite">
          <span className="save-ic" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <span className="save-text">
            <b>{saved ? "Миссия сохранена" : dirty ? "Есть несохранённые изменения" : "Всё сохранено"}</b>
            <small>{saved ? "ИИ будет учитывать её в советах" : `Заполнено ${filled} из ${FIELDS.length}`}</small>
          </span>
          <button className="primary compact" onClick={save} disabled={saving || !dirty}>
            {saving ? "Сохраняю..." : "Сохранить"}
          </button>
        </div>
      )}
    </div>
  );
}
