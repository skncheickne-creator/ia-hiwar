// Audios des discussions : la voix de l'élève et la voix du professeur IA.
// Le téléphone envoie l'audio déjà encodé (base64) ; le serveur le range et le rend tel quel, sans conversion.
import { identify, json } from "../../lib/auth.js";
import { safeDb, now } from "../../lib/db.js";

const MAX_CHARS = 1_900_000; // limite d'une ligne de la base (≈ 1,4 Mo d'audio)
const USER_TYPES = ["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav"];

const ownerOf = (who) => (who.role === "teacher" ? "teacher" : who.role === "student" ? who.id : null);

// Ranger l'audio d'un message : { messageId, mime, data }.
export async function save({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const owner = ownerOf(who);
  if (!owner) return json({ error: "Les audios des invités ne sont pas enregistrés." }, 403);
  const d = await safeDb(env);
  if (!d) return json({ error: "Base de données non reliée." }, 503);

  const body = await request.json().catch(() => ({}));
  const mime = String(body.mime || "").split(";")[0].toLowerCase();
  const data = typeof body.data === "string" ? body.data : "";
  const messageId = Number(body.messageId);
  if (!data || !Number.isInteger(messageId)) return json({ error: "Audio incomplet." }, 400);
  if (data.length > MAX_CHARS) return json({ error: "Audio trop long pour être gardé." }, 413);
  if (data.indexOf('"') !== -1 || data.indexOf("\\") !== -1 || /[^A-Za-z0-9+/=]/.test(data.slice(0, 2000))) {
    return json({ error: "Audio illisible." }, 400);
  }

  // Le message doit appartenir à une discussion de cette personne, et ne pas avoir déjà d'audio.
  const msg = await d.prepare(
    `SELECT m.role, m.audio_id FROM messages m JOIN conversations c ON c.id = m.conversation_id
     WHERE m.id = ? AND c.student_id = ?`,
  ).bind(messageId, owner).first();
  if (!msg) return json({ error: "Message introuvable." }, 404);
  if (msg.audio_id) return json({ id: msg.audio_id });
  const allowed = msg.role === "assistant" ? ["audio/mpeg", "audio/wav"] : USER_TYPES;
  if (!allowed.includes(mime)) return json({ error: "Format audio non pris en charge." }, 415);

  const id = crypto.randomUUID();
  await d.batch([
    d.prepare("INSERT INTO audio (id, owner, mime, data, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, owner, mime, data, now()),
    d.prepare("UPDATE messages SET audio_id = ? WHERE id = ?").bind(id, messageId),
  ]);
  return json({ id });
}

// Rendre un audio : à son propriétaire, ou au professeur.
export async function get({ request, env, params }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const d = await safeDb(env);
  if (!d) return json({ error: "Base de données non reliée." }, 503);
  const row = await d.prepare("SELECT owner, mime, data FROM audio WHERE id = ?").bind(params.id).first();
  if (!row || (who.role !== "teacher" && row.owner !== ownerOf(who))) return json({ error: "Audio introuvable." }, 404);
  return new Response(row.data, {
    headers: { "content-type": "text/plain; charset=utf-8", "x-media-type": row.mime, "cache-control": "private, max-age=86400" },
  });
}
