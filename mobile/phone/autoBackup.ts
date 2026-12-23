// Автокопия: с выбранным интервалом (1, 7, 14 или 30 дней; при открытии приложения) копия данных пишется в папку, которую человек выбрал один раз.
// Папку можно выбрать на Google Диске: Android показывает Диск как обычное хранилище.
// Хранятся последние 7 копий, старые удаляются. Копию можно зашифровать паролем.
import { localRequest, ready } from "../shim/server";
import { encryptBackup } from "./backupCrypto";
import { isNative } from "./native";
import { nativeFolderInfo, nativePruneBackups, nativeWriteBackup } from "./nativeExtras";

const KEY = "navigator:autobackup";
const PREFIX = "navigator-";
const KEEP = 7;
export const INTERVALS = [1, 7, 14, 30] as const;
export type Interval = (typeof INTERVALS)[number];
const DAY_MS = 24 * 3600_000;
const SLACK_MS = 2 * 3600_000; // запас в два часа, чтобы открытие в то же время суток засчитывалось

export interface AutoBackupState {
  enabled: boolean;
  password: string; // пустой: копия открытым текстом
  lastAt: string | null;
  lastError: string | null;
  everyDays: Interval; // как часто делать копию
}

const DEFAULT: AutoBackupState = { enabled: false, password: "", lastAt: null, lastError: null, everyDays: 7 };

export function readAutoBackup(): AutoBackupState {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (r && typeof r === "object") {
      return {
        enabled: r.enabled === true,
        password: typeof r.password === "string" ? r.password : "",
        lastAt: typeof r.lastAt === "string" && !isNaN(Date.parse(r.lastAt)) ? r.lastAt : null,
        lastError: typeof r.lastError === "string" ? r.lastError : null,
        everyDays: (INTERVALS as readonly number[]).includes(r.everyDays) ? r.everyDays : 7,
      };
    }
  } catch {
    /* повреждено: значения по умолчанию */
  }
  return { ...DEFAULT };
}

export function writeAutoBackup(s: AutoBackupState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* не сохранится */
  }
  window.dispatchEvent(new Event("navigator:autobackup"));
}

export function autoBackupDue(s: AutoBackupState, now = Date.now()): boolean {
  if (!s.enabled) return false;
  if (!s.lastAt) return true;
  return now - Date.parse(s.lastAt) >= s.everyDays * DAY_MS - SLACK_MS;
}

let running: Promise<boolean> | null = null;

// force: сделать сейчас, не дожидаясь суток («Скопировать сейчас»)
export function runAutoBackup(force = false): Promise<boolean> {
  if (!isNative()) return Promise.resolve(false);
  if (!running) running = doBackup(force).finally(() => (running = null));
  return running;
}

async function doBackup(force: boolean): Promise<boolean> {
  const s = readAutoBackup();
  if (!s.enabled || (!force && !autoBackupDue(s))) return false;
  try {
    const folder = await nativeFolderInfo();
    if (!folder.configured || !folder.ok) throw new Error("Папка недоступна: выбери её заново");
    await ready();
    const res = await localRequest("GET", "/account/export");
    if (res.status >= 400) throw new Error("Не удалось собрать данные");
    let text = new TextDecoder().decode(res.body as unknown as Uint8Array);
    if (s.password) {
      if (!globalThis.crypto?.subtle) throw new Error("Шифрование недоступно на этом устройстве");
      text = await encryptBackup(text, s.password);
    }
    const n = new Date();
    const day = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
    await nativeWriteBackup(`${PREFIX}${day}.json`, text);
    await nativePruneBackups(PREFIX, KEEP);
    writeAutoBackup({ ...readAutoBackup(), lastAt: new Date().toISOString(), lastError: null });
    return true;
  } catch (e: any) {
    writeAutoBackup({ ...readAutoBackup(), lastError: String(e?.message ?? e ?? "ошибка").slice(0, 200) });
    return false;
  }
}

export function startAutoBackup() {
  setTimeout(() => void runAutoBackup().catch(() => {}), 6000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void runAutoBackup().catch(() => {});
  });
}
