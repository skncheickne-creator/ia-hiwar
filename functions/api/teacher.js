// Espace professeur : élèves (codes personnels), leurs discussions, et textes ajoutés depuis l'app.
import { identifyTeacher, json } from "../../lib/auth.js";
import { safeDb, now, newCode, normalizeCode, sha256 } from "../../lib/db.js";
import { allTexts, forgetTexts } from "../../lib/knowledge.js";

const noDb = () =>
  json({ error: "La base de données n'est pas encore reliée à l'app. Voir le README, section « Base de données »." }, 503);

async function setup(request, env) {
  const who = await identifyTeacher(request, env);
  if (who instanceof Response) return { stop: who };
  const d = await safeDb(env);
  if (!d) return { stop: noDb() };
  return { d };
}

// Crée un code unique et renvoie [code, empreinte].
async function uniqueCode(d) {
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const hash = await sha256(normalizeCode(code));
    const taken = await d.prepare("SELECT 1 FROM students WHERE code_hash = ?").bind(hash).first();
    if (!taken) return [code, hash];
  }
  throw new Error("Impossible de créer un code unique.");
}

export async function students({ request, env }) {
  const { d, stop } = await setup(request, env);
  if (stop) return stop;
  const { results } = await d.prepare(
    `SELECT s.id, s.name, s.active, s.created_at, s.expires_at, s.call_unlimited,
       (SELECT COUNT(*) FROM conversations c WHERE c.student_id = s.id) AS conversations,
       (SELECT MAX(c.updated_at) FROM conversations c WHERE c.student_id = s.id) AS last_activity
     FROM students s ORDER BY s.name COLLATE NOCASE`,
  ).all();
  return json({ students: results || [] });
}

export async function addStudent({ request, env }) {
  const { d, stop } = await setup(request, env);
  if (stop) return stop;
  const body = await request.json().catch(() => ({}));
  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!name) return json({ error: "Donne un prénom à l'élève." }, 400);
  const [code, hash] = await uniqueCode(d);
  const id = crypto.randomUUID();
  const expires = addMonths(null, body.months);
  await d.prepare("INSERT INTO students (id, name, code_hash, active, created_at, expires_at) VALUES (?, ?, ?, 1, ?, ?)")
    .bind(id, name, hash, now(), expires).run();
  return json({ id, name, code, expires });
}

export async function resetCode({ request, env, params }) {
  const { d, stop } = await setup(request, env);
  if (stop) return stop;
  const st = await d.prepare("SELECT name FROM students WHERE id = ?").bind(params.id).first();
  if (!st) return json({ error: "Élève introuvable." }, 404);
  const [code, hash] = await uniqueCode(d);
  await d.prepare("UPDATE students SET code_hash = ? WHERE id = ?").bind(hash, params.id).run();
  return json({ id: params.id, name: st.name, code });
}

// Date de fin d'un accès : « months » mois après la date donnée (ou après aujourd'hui si elle est passée).
// months = 0 (ou absent) : accès illimité.
function addMonths(from, months) {
  const m = Number(months) || 0;
  if (m <= 0) return null;
  const start = from && from > new Date().toISOString() ? new Date(from) : new Date();
  start.setMonth(start.getMonth() + Math.min(m, 60));
  return start.toISOString();
}

// Prolonger (ou rendre illimité) l'accès d'un élève. Son code ne change pas.
export async function extend({ request, env, params }) {
  const { d, stop } = await setup(request, env);
  if (stop) return stop;
  const body = await request.json().catch(() => ({}));
  const st = await d.prepare("SELECT expires_at FROM students WHERE id = ?").bind(params.id).first();
  if (!st) return json({ error: "Élève introuvable." }, 404);
  const expires = Number(body.months) > 0 ? addMonths(st.expires_at, body.months) : null;
  await d.prepare("UPDATE students SET expires_at = ? WHERE id = ?").bind(expires, params.id).run();
  return json({ id: params.id, expires });
}

// Appel en direct : limité (CALL_MINUTES par jour) ou illimité pour cet élève.
export async function setCall({ request, env, params }) {
  const { d, stop } = await setup(request, env);
  if (stop) return stop;
  const body = await request.json().catch(() => ({}));
  await d.prepare("UPDATE students SET call_unlimited = ? WHERE id = ?").bind(body.unlimited ? 1 : 0, params.id).run();
  return json({ id: params.id, unlimited: !!body.unlimited });
}

export async function setActive({ request, env, params }) {
  const { d, stop } = await setup(request, env);
  if (stop) return stop;
  const body = await request.json().catch(() => ({}));
  await d.prepare("UPDATE students SET active = ? WHERE id = ?").bind(body.active ? 1 : 0, params.id).run();
  return json({ ok: true });
}

export async function studentConversations({ request, env, params }) {
  const { d, stop } = await setup(request, env);
  if (stop) return stop;
  const { results } = await d.prepare(
    `SELECT c.id, c.title, c.updated_at, c.universe, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS count
     FROM conversations c WHERE c.student_id = ? ORDER BY c.updated_at DESC LIMIT 200`,
  ).bind(params.id).all();
  return json({ conversations: results || [] });
}

export async function texts({ request, env }) {
  const who = await identifyTeacher(request, env);
  if (who instanceof Response) return who;
  const all = await allTexts(env);
  return json({
    database: !!(await safeDb(env)),
    texts: all.map((t) => ({ id: t.id || null, title: t.title, source: t.source, length: t.body.length })),
  });
}

export async function addText({ request, env }) {
  const { d, stop } = await setup(request, env);
  if (stop) return stop;
  const body = await request.json().catch(() => ({}));
  const title = String(body.title || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const text = String(body.body || "").trim().slice(0, 60000);
  if (!title || !text) return json({ error: "Il faut un titre et un texte." }, 400);
  const id = crypto.randomUUID();
  await d.prepare("INSERT INTO texts (id, title, body, created_at) VALUES (?, ?, ?, ?)").bind(id, title, text, now()).run();
  forgetTexts();
  return json({ id, title });
}

export async function removeText({ request, env, params }) {
  const { d, stop } = await setup(request, env);
  if (stop) return stop;
  await d.prepare("DELETE FROM texts WHERE id = ?").bind(params.id).run();
  forgetTexts();
  return json({ ok: true });
}
