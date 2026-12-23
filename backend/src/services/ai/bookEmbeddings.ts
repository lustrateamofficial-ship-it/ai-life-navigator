import { env, isGeminiConfigured } from "../../config/env.js";

// Смысловые векторы текста (эмбеддинги) от Gemini: по ним находятся места в книгах, близкие по смыслу,
// даже если в них нет тех же слов. Сырой REST, как и остальные провайдеры в проекте.

export const EMBED_MODEL = "gemini-embedding-001";
export const EMBED_DIM = 768;
export const EMBED_BATCH_MAX = 100;

export class EmbedError extends Error {
  constructor(message: string, public status: number, public daily = false) {
    super(message);
  }
}

export const isEmbeddingConfigured = isGeminiConfigured;

export function l2normalize(v: number[]): Float32Array {
  let s = 0;
  for (const x of v) s += x * x;
  const n = Math.sqrt(s) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i]! / n;
  return out;
}

// kind: "doc" — отрывки книг, "query" — слова человека. Модель обучена на этой паре, так точнее.
export async function embedTexts(texts: string[], kind: "doc" | "query"): Promise<Float32Array[]> {
  if (!isGeminiConfigured()) throw new EmbedError("Gemini not configured", 0);
  if (!texts.length) return [];
  if (texts.length > EMBED_BATCH_MAX) throw new EmbedError("Слишком большая пачка", 0);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${EMBED_MODEL}:batchEmbedContents`;
  const body = (withTask: boolean) =>
    JSON.stringify({
      requests: texts.map((t) => ({
        model: `models/${EMBED_MODEL}`,
        content: { parts: [{ text: t.slice(0, 6000) }] },
        ...(withTask ? { taskType: kind === "doc" ? "RETRIEVAL_DOCUMENT" : "RETRIEVAL_QUERY" } : {}),
        outputDimensionality: EMBED_DIM,
      })),
    });
  const call = (withTask: boolean) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiApiKey }, body: body(withTask) });
  let res = await call(true);
  // если эта версия API не принимает тип задачи, пробуем без него: векторы чуть хуже, но работают
  if (res.status === 400) res = await call(false);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new EmbedError(`Embeddings API error: ${res.status} ${text.slice(0, 300)}`, res.status, /PerDay|per day/i.test(text));
  }
  const data = (await res.json()) as { embeddings?: Array<{ values?: number[] }> };
  const list = data.embeddings ?? [];
  if (list.length !== texts.length || list.some((e) => !e.values?.length)) throw new EmbedError("Embeddings API: неполный ответ", 502);
  return list.map((e) => l2normalize(e.values!));
}
