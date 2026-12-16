// Qui parle à l'app ?
// - le professeur : code TEACHER_CODE (secret Cloudflare) ;
// - un élève : son code personnel, créé dans l'espace professeur ;
// - un invité : l'ancien code commun APP_CODE (rien n'est enregistré) ;
// - un visiteur sans code (bouton « Je veux seulement visiter ») : comme un invité, avec une limite par jour.
import { safeDb, sha256, normalizeCode } from "./db.js";

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

// Le code arrive encodé (voir index.html). On le décode et on efface ce qu'un clavier de téléphone
// a pu changer : tirets longs, espaces invisibles, majuscule automatique.
function clean(raw) {
  let c = String(raw || "");
  try { c = decodeURIComponent(c); } catch {}
  return c.replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-").replace(/[\u00A0\u200B-\u200D\u2060\uFEFF]/g, "").trim();
}
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

export async function identify(request, env) {
  const code = clean(request.headers.get("x-hiwar-code"));
  if (!code) return json({ error: "Entre ton code d'accès." }, 401);

  if (env.TEACHER_CODE && same(code, env.TEACHER_CODE)) return { role: "teacher", name: "Professeur" };
  if (code === VISIT) return visitor(request, env);

  const d = await safeDb(env);
  if (d) {
    const row = await d
      .prepare("SELECT id, name, expires_at, call_unlimited FROM students WHERE code_hash = ? AND active = 1")
      .bind(await sha256(normalizeCode(code)))
      .first();
    // Code à durée limitée (6 mois, 1 an…) : après la date de fin, l'accès est fermé jusqu'à la prolongation.
    if (row && row.expires_at && row.expires_at < new Date().toISOString()) {
      return json({ error: "Ton accès à Ḥiwār est terminé. Pour le renouveler, écris-nous sur WhatsApp au +221 78 593 66 47 : ton code restera le même.", expired: true, name: row.name }, 401);
    }
    if (row) return { role: "student", id: row.id, name: row.name, expires: row.expires_at || null, callUnlimited: !!row.call_unlimited };
  }

  if (env.APP_CODE && same(code, env.APP_CODE)) return { role: "guest", name: "" };
  if (!env.APP_CODE && !env.TEACHER_CODE && !d) {
    return json({ error: "Aucun code d'accès n'est configuré dans Cloudflare." }, 500);
  }
  return json({ error: "Code d'accès incorrect." }, 401);
}

// Visite sans code : rien n'est enregistré, et chaque appareil (adresse IP) a une limite d'appels
// payants par jour (VISIT_LIMIT, 90 par défaut, soit environ 30 échanges). VISIT_LIMIT=0 ferme la visite.
export const VISIT = "visite";
const PAID = ["/api/chat", "/api/transcribe", "/api/speak", "/api/read"];
async function visitor(request, env) {
  const limit = env.VISIT_LIMIT === undefined || env.VISIT_LIMIT === "" ? 90 : Number(env.VISIT_LIMIT);
  if (!limit) return json({ error: "La visite sans code est fermée pour le moment. Demande ton code sur WhatsApp." }, 401);
  const path = new URL(request.url).pathname;
  if (!PAID.includes(path)) return { role: "guest", name: "", visit: true };
  const d = await safeDb(env);
  if (d) {
    const ip = request.headers.get("cf-connecting-ip") || "local";
    const key = new Date().toISOString().slice(0, 10) + ":" + (await sha256(ip)).slice(0, 16);
    const row = await d
      .prepare("INSERT INTO visits (key, n) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET n = n + 1 RETURNING n")
      .bind(key).first().catch(() => null);
    if (row && row.n > limit) {
      return json({ error: "Tu as bien profité de la visite pour aujourd'hui ! Pour continuer, demande ton code personnel sur WhatsApp (+221 78 593 66 47)." }, 429);
    }
  }
  return { role: "guest", name: "", visit: true };
}

// Pour les services réservés au professeur.
export async function identifyTeacher(request, env) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  if (who.role !== "teacher") return json({ error: "Réservé au professeur." }, 403);
  return who;
}
