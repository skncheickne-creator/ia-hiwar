// Qui parle à l'app ?
// - le professeur : code TEACHER_CODE (secret Cloudflare) ;
// - un élève : son code personnel, créé dans l'espace professeur ;
// - un invité : l'ancien code commun APP_CODE (rien n'est enregistré).
import { safeDb, sha256, normalizeCode } from "./db.js";

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function identify(request, env) {
  const code = (request.headers.get("x-hiwar-code") || "").trim();
  if (!code) return json({ error: "Entre ton code d'accès." }, 401);

  if (env.TEACHER_CODE && code === env.TEACHER_CODE) return { role: "teacher", name: "Professeur" };

  const d = await safeDb(env);
  if (d) {
    const row = await d
      .prepare("SELECT id, name FROM students WHERE code_hash = ? AND active = 1")
      .bind(await sha256(normalizeCode(code)))
      .first();
    if (row) return { role: "student", id: row.id, name: row.name };
  }

  if (env.APP_CODE && code === env.APP_CODE) return { role: "guest", name: "" };
  if (!env.APP_CODE && !env.TEACHER_CODE && !d) {
    return json({ error: "Aucun code d'accès n'est configuré dans Cloudflare." }, 500);
  }
  return json({ error: "Code d'accès incorrect." }, 401);
}

// Pour les services réservés au professeur.
export async function identifyTeacher(request, env) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  if (who.role !== "teacher") return json({ error: "Réservé au professeur." }, 403);
  return who;
}
