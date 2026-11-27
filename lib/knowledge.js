// Tous les textes que le professeur connaît : ceux de GitHub (dossier « textes ») + ceux ajoutés dans l'app.
import { TEXTS } from "./texts.js";
import { safeDb } from "./db.js";

let cache = null, cachedAt = 0;

export function forgetTexts() {
  cache = null;
}

export async function allTexts(env) {
  if (cache && Date.now() - cachedAt < 30000) return cache;
  const d = await safeDb(env);
  let extra = [];
  if (d) {
    const { results } = await d.prepare("SELECT id, title, body FROM texts ORDER BY created_at").all();
    extra = results || [];
  }
  cache = [
    ...TEXTS.map((t) => ({ title: t.title, body: t.body, source: "github" })),
    ...extra.map((t) => ({ id: t.id, title: t.title, body: t.body, source: "app" })),
  ];
  cachedAt = Date.now();
  return cache;
}
