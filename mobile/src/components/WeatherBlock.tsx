import { weatherLines, type DayWeather } from "../../phone/daily";

// Погода по строкам: отдельно день (солнце) и ночь (луна), чтобы сразу было видно, когда холодно и когда сыро.
export function WeatherBlock({ w, title = "Погода" }: { w: DayWeather; title?: string }) {
  const rows = weatherLines(w);
  return (
    <div className="wx" aria-label={title}>
      <div className="wx-title">{title}</div>
      {rows.map((r, i) => (
        <div className="wx-row" key={i}>
          {r.label && (
            <b className="wx-label">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {r.label === "День" ? (
                  <>
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                  </>
                ) : (
                  <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
                )}
              </svg>
              {r.label}
            </b>
          )}
          <span>{r.text}</span>
        </div>
      ))}
    </div>
  );
}
