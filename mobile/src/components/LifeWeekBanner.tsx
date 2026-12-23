import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { lifeLeft, readDaily } from "../../phone/daily";
import { hapticNotification } from "../platform/sdk";

const KEY = "navigator:life-week-seen";

// Когда число прожитых недель выросло, на «Сегодня» крупно: ещё одна неделя прожита, на что она была потрачена?
// Первое открытие только запоминает текущее число, чтобы баннер не выскакивал сразу после включения.
export function LifeWeekBanner() {
  const navigate = useNavigate();
  const [lived, setLived] = useState<number | null>(null);

  useEffect(() => {
    const l = lifeLeft(readDaily());
    if (!l) return;
    let seen: number | null = null;
    try {
      const raw = localStorage.getItem(KEY);
      seen = raw === null ? null : Number(raw);
    } catch {
      /* без памяти баннер не показываем: иначе он вылезал бы при каждом запуске */
      return;
    }
    if (seen === null || !Number.isFinite(seen)) {
      try {
        localStorage.setItem(KEY, String(l.lived));
      } catch {
        /* не сохранится */
      }
      return;
    }
    if (l.lived > seen) {
      setLived(l.lived);
      hapticNotification("success");
    }
  }, []);

  if (lived === null) return null;
  const close = () => {
    try {
      localStorage.setItem(KEY, String(lived));
    } catch {
      /* баннер покажется снова */
    }
    setLived(null);
  };
  return (
    <section className="life-week" role="status" aria-label="Ещё одна неделя жизни прожита">
      <h3>Ещё одна неделя жизни прожита</h3>
      <p className="lw-q">На что она была потрачена?</p>
      <p className="lw-n">Прожито недель: {lived.toLocaleString("ru-RU")}</p>
      <div className="lw-actions">
        <button
          className="primary"
          onClick={() => {
            close();
            navigate("/?write=1");
          }}
        >
          Записать итоги недели
        </button>
        <button className="secondary" onClick={close}>
          Закрыть
        </button>
      </div>
    </section>
  );
}
