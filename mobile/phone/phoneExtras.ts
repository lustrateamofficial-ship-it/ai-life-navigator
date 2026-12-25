// Настройки, которые живут только на телефоне, но должны попадать в копию данных:
// бюджет по категориям и время вечернего вопроса. Дописываются в файл копии отдельным разделом,
// серверная часть о нём не знает и просто не трогает.
import { readEvening, writeEvening, type EveningSettings } from "./evening";
import { readLayouts, writeLayouts, normalizeLayouts, type Layouts } from "./homeLayout";
import { readDaily, writeDaily, normalizeDaily, readPlans, writePlans, type DailySettings } from "./daily";
import { readStreakDays, mergeStreakDays, readSkips, mergeSkips } from "./streak";
import { readStart, writeStart, normalizeStart, type WeightStart } from "./weightGoal";
import { readCelebrate, writeCelebrate, normalizeCelebrate, type CelebrateSettings } from "./celebrate";
import { readSchedule, writeSchedule, normalizeSchedule, scheduleCount, type WeekSchedule } from "./weekSchedule";
import { readAppearance, writeAppearance, normalizeAppearance, type Appearance } from "./appearance";

const BUDGET_KEY = "navigator:budget";

export type BudgetLimits = Record<string, number>;

export function readBudget(): BudgetLimits {
  try {
    const raw = JSON.parse(localStorage.getItem(BUDGET_KEY) ?? "{}");
    const out: BudgetLimits = {};
    for (const [k, v] of Object.entries(raw ?? {})) if (typeof v === "number" && v > 0 && isFinite(v)) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

export function writeBudget(limits: BudgetLimits) {
  try {
    localStorage.setItem(BUDGET_KEY, JSON.stringify(limits));
  } catch {
    /* хранилище недоступно: лимиты не сохранятся */
  }
}

export interface PhoneExtras {
  budget: BudgetLimits;
  evening: EveningSettings;
  appearance: Appearance;
  celebrate?: CelebrateSettings;
  daily: DailySettings;
  dayPlans: ReturnType<typeof readPlans>;
  homeLayout: Layouts;
  weightStart: WeightStart | null;
  streakDays?: string[];
  streakSkips?: string[];
  weekSchedule?: WeekSchedule;
}

export function collectExtras(): PhoneExtras {
  return { budget: readBudget(), evening: readEvening(), appearance: readAppearance(), celebrate: readCelebrate(), daily: readDaily(), dayPlans: readPlans(), homeLayout: readLayouts(), weightStart: readStart(), streakDays: readStreakDays(), streakSkips: readSkips(), weekSchedule: readSchedule() };
}

export function applyExtras(raw: any) {
  if (!raw || typeof raw !== "object") return;
  if (raw.budget && typeof raw.budget === "object") {
    const merged = { ...readBudget() };
    for (const [k, v] of Object.entries(raw.budget)) if (typeof v === "number" && v > 0 && isFinite(v)) merged[k] = v;
    writeBudget(merged);
  }
  const e = raw.evening;
  if (e && typeof e.enabled === "boolean" && typeof e.time === "string" && /^\d{2}:\d{2}$/.test(e.time)) writeEvening(e);
  if (raw.appearance && typeof raw.appearance === "object") writeAppearance(normalizeAppearance(raw.appearance));
  if (raw.celebrate && typeof raw.celebrate === "object") writeCelebrate(normalizeCelebrate(raw.celebrate));
  if (raw.daily && typeof raw.daily === "object") writeDaily(normalizeDaily(raw.daily));
  if (raw.homeLayout && typeof raw.homeLayout === "object") writeLayouts(normalizeLayouts(raw.homeLayout));
  if (raw.weightStart) { const w = normalizeStart(raw.weightStart); if (w && !readStart()) writeStart(w); }
  if (Array.isArray(raw.streakDays)) mergeStreakDays(raw.streakDays);
  if (Array.isArray(raw.streakSkips)) mergeSkips(raw.streakSkips);
  if (raw.weekSchedule && typeof raw.weekSchedule === "object") { const w = normalizeSchedule(raw.weekSchedule); if (scheduleCount(w) > 0) writeSchedule(w); }
  if (raw.dayPlans && typeof raw.dayPlans === "object") writePlans({ ...readPlans(), ...raw.dayPlans });
}
