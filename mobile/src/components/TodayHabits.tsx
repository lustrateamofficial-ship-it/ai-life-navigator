import { useEffect, useState } from "react";
import { api } from "../api/client";
import { hapticImpact, hapticNotification } from "../platform/sdk";
import { toast } from "../../phone/feedback";

interface Habit {
  id: string;
  title: string;
  status: string;
  streak: number;
  logs: Array<{ date: string; completed: boolean }>;
}

const pad = (n: number) => String(n).padStart(2, "0");
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const days = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "день" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "дня" : "дней"}`;

// Привычки на экране «Сегодня»: отдельные яркие строки с круглой отметкой и огоньком серии, чтобы не путать с обычными задачами.
export function TodayHabits() {
  const [habits, setHabits] = useState<Habit[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    try {
      const all = await api.get<Habit[]>("/habits");
      setHabits(all.filter((h) => h.status === "active"));
    } catch {
      setHabits([]);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  if (!habits || habits.length === 0) return null;
  const key = todayKey();
  const isDone = (h: Habit) => h.logs.some((l) => l.completed && l.date.slice(0, 10) === key);

  async function toggle(h: Habit) {
    if (busy) return;
    setBusy(h.id);
    try {
      const done = isDone(h);
      await api.post(`/habits/${h.id}/log`, { completed: !done });
      if (done) hapticImpact("light");
      else {
        hapticNotification("success");
        toast("Привычка отмечена");
      }
      await load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="today-habits" aria-label="Привычки на сегодня">
      <div className="th-title">Привычки на сегодня</div>
      {habits.map((h) => {
        const done = isDone(h);
        return (
          <div className={`habit-row ${done ? "done" : ""}`} key={h.id}>
            <button className="habit-check" onClick={() => toggle(h)} disabled={busy === h.id} aria-pressed={done} aria-label={`${done ? "Снять отметку" : "Отметить"}: ${h.title}`}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </button>
            <span className="habit-text">
              <b>{h.title}</b>
              <small>{done ? "Сделано сегодня" : h.streak > 0 ? `Серия: ${days(h.streak)}` : "Начни серию сегодня"}</small>
            </span>
            <span className="habit-flame" aria-hidden="true" title="Привычка">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                <path d="M12 2c1 3-1 4.5-2.4 6.3C8.3 10 7 11.8 7 14.5A5 5 0 0 0 12 20a5 5 0 0 0 5-5.5c0-2-.9-3.2-1.8-4.4-.3 1-1 1.7-1.7 2 .4-3-1-5.8-1.5-7.1z" />
              </svg>
              {h.streak > 0 && <i>{h.streak}</i>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
