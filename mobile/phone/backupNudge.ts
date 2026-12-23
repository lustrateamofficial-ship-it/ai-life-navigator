// Напоминание «Сохрани копию записей» на экране «Сегодня»: его можно отложить на 3 дня, закрыть (до следующего цикла) и совсем выключить в настройках.
const KEY = "navigator:backup-nudge";
export const NUDGE_EVENT = "navigator:backup-nudge";
const DAY = 86_400_000;

export interface NudgeState {
  enabled: boolean; // показывать напоминание вообще
  hiddenUntil: number; // не показывать до этого момента (мс)
}

export function readNudge(): NudgeState {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (r && typeof r === "object") return { enabled: r.enabled !== false, hiddenUntil: Number.isFinite(r.hiddenUntil) ? r.hiddenUntil : 0 };
  } catch {
    /* повреждено: значения по умолчанию */
  }
  return { enabled: true, hiddenUntil: 0 };
}

export function writeNudge(s: NudgeState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* не сохранится */
  }
  window.dispatchEvent(new Event(NUDGE_EVENT));
}

export const snoozeNudge = (days: number, now = Date.now()) => writeNudge({ ...readNudge(), hiddenUntil: now + days * DAY });
export const nudgeVisible = (s: NudgeState, now = Date.now()) => s.enabled && now >= s.hiddenUntil;
