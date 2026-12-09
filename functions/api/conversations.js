// Les discussions enregistrées : l'élève voit les siennes, le professeur voit toutes celles d'un élève.
import { identify, json } from "../../lib/auth.js";
import { safeDb } from "../../lib/db.js";

const noDb = () => json({ error: "La base de données n'est pas encore reliée : les discussions ne sont pas enregistrées." }, 503);

// Liste des discussions de l'élève connecté.
export async function list({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  if (who.role !== "student" && who.role !== "teacher") return json({ conversations: [] });
  const owner = who.role === "teacher" ? "teacher" : who.id;
  const d = await safeDb(env);
  if (!d) return noDb();
  const { results } = await d.prepare(
    `SELECT c.id, c.title, c.updated_at, c.universe, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS count
     FROM conversations c WHERE c.student_id = ? ORDER BY c.updated_at DESC LIMIT 100`,
  ).bind(owner).all();
  return json({ conversations: results || [] });
}

// Une discussion complète (l'élève propriétaire ou le professeur).
export async function get({ request, env, params }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const d = await safeDb(env);
  if (!d) return noDb();
  const conv = await d.prepare("SELECT * FROM conversations WHERE id = ?").bind(params.id).first();
  if (!conv || (who.role !== "teacher" && !(who.role === "student" && conv.student_id === who.id))) {
    return json({ error: "Discussion introuvable." }, 404);
  }
  const { results } = await d.prepare(
    "SELECT id, role, content, created_at, audio_id FROM messages WHERE conversation_id = ? ORDER BY id",
  ).bind(params.id).all();
  const media = await d.prepare(
    "SELECT id, kind, title, name, thumb, body, created_at FROM media WHERE conversation_id = ? ORDER BY created_at",
  ).bind(params.id).all().then((r) => r.results || []).catch(() => []);
  return json({
    media,
    conversation: {
      id: conv.id, title: conv.title, mode: conv.mode, updated_at: conv.updated_at, universe: conv.universe || "arabe",
      attached: conv.attached_body ? { title: conv.attached_title || "", body: conv.attached_body } : null,
    },
    messages: results || [],
  });
}

// Renommer une de ses discussions : { title }.
export async function rename({ request, env, params }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const d = await safeDb(env);
  if (!d) return noDb();
  const body = await request.json().catch(() => ({}));
  const title = String(body.title || "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!title) return json({ error: "Donne un nom à la discussion." }, 400);
  const owner = who.role === "teacher" ? "teacher" : who.id;
  const conv = await d.prepare("SELECT student_id FROM conversations WHERE id = ?").bind(params.id).first();
  if (!conv || (who.role !== "teacher" && conv.student_id !== owner)) return json({ error: "Discussion introuvable." }, 404);
  await d.prepare("UPDATE conversations SET title = ? WHERE id = ?").bind(title, params.id).run();
  return json({ ok: true, title });
}

// Supprimer une de ses discussions.
export async function remove({ request, env, params }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const d = await safeDb(env);
  if (!d) return noDb();
  const conv = await d.prepare("SELECT student_id FROM conversations WHERE id = ?").bind(params.id).first();
  if (!conv || (who.role !== "teacher" && conv.student_id !== who.id)) return json({ error: "Discussion introuvable." }, 404);
  await d.batch([
    d.prepare("DELETE FROM audio WHERE id IN (SELECT audio_id FROM messages WHERE conversation_id = ? AND audio_id IS NOT NULL)").bind(params.id),
    d.prepare("DELETE FROM messages WHERE conversation_id = ?").bind(params.id),
    d.prepare("DELETE FROM media WHERE conversation_id = ?").bind(params.id),
    d.prepare("DELETE FROM conversations WHERE id = ?").bind(params.id),
  ]);
  return json({ ok: true });
}
