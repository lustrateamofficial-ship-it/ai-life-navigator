import { useEffect } from "react";
import { addDaysKey, keyOf, nextWeekend } from "../../phone/taskParse";
import { whenLabel, type When } from "../../phone/taskGroups";

// Один выбор срока вместо трёх полей: быстрые варианты, другая дата, время напоминания и повтор.
const REPEATS: Array<[string, string]> = [
  ["", "Не повторять"],
  ["daily", "Каждый день"],
  ["weekdays", "По будням"],
  ["weekends", "По выходным"],
  ["weekly", "Каждую неделю"],
  ["monthly", "Каждый месяц"],
];

export function WhenSheet({ value, onChange, onClose, title = "Когда" }: { value: When; onChange: (w: When) => void; onClose: () => void; title?: string }) {
  const today = keyOf(new Date());
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const set = (patch: Partial<When>) => onChange({ ...value, ...patch });
  const pickDay = (date: string) => set({ date, someday: false });
  const quick: Array<[string, string]> = [
    [today, "Сегодня"],
    [addDaysKey(today, 1), "Завтра"],
    [nextWeekend(today) === today ? addDaysKey(today, 7) : nextWeekend(today), "Выходные"],
    [addDaysKey(today, 7), "Через неделю"],
  ];
  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className="sheet when-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h3>{title}</h3>
        <p className="small when-now">{whenLabel(value, today)}</p>
        <div className="when-chips" role="group" aria-label="Быстрый выбор дня">
          {quick.map(([key, label]) => (
            <button key={label} className="chip" aria-pressed={!value.someday && value.date === key} onClick={() => pickDay(key)}>
              {label}
            </button>
          ))}
          <button className="chip" aria-pressed={value.someday} onClick={() => set({ someday: true, date: null, time: null, repeat: null })}>
            Когда-нибудь
          </button>
        </div>
        <label className="when-field">
          <span className="small">Другая дата</span>
          <input type="date" aria-label="Другая дата" value={value.date ?? ""} onChange={(e) => (e.target.value ? pickDay(e.target.value) : set({ date: null }))} />
        </label>
        {!value.someday && (
          <>
            <label className="when-field">
              <span className="small">Напомнить в</span>
              <span className="when-time">
                <input type="time" aria-label="Напомнить в" value={value.time ?? ""} onChange={(e) => set({ time: e.target.value || null, date: value.date ?? today })} />
                {value.time && (
                  <button className="chip" onClick={() => set({ time: null })} aria-label="Убрать напоминание">
                    Без напоминания
                  </button>
                )}
              </span>
            </label>
            <div className="small when-lab">Повтор</div>
            <div className="when-chips" role="group" aria-label="Повтор">
              {REPEATS.map(([id, label]) => (
                <button key={id || "none"} className="chip" aria-pressed={(value.repeat ?? "") === id} onClick={() => set({ repeat: id || null, date: value.date ?? today })}>
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
        <button className="primary when-done" onClick={onClose}>
          Готово
        </button>
      </div>
    </div>
  );
}
