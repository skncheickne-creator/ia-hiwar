// Carnet d'erreurs : les fautes que les professeurs ont corrigées (deux au plus par échange).
import { identify, json } from "../../lib/auth.js";
import { safeDb } from "../../lib/db.js";

async function owner(request, env) {
  const who = await identify(request, env);
  if (who instanceof Response) return { stop: who };
  if (who.role !== "student" && who.role !== "teacher") return { stop: json({ errors: [], saved: false }) };
  const d = await safeDb(env);
  if (!d) return { stop: json({ errors: [], saved: false }) };
  return { d, owner: who.role === "teacher" ? "teacher" : who.id };
}

export async function list({ request, env }) {
  const { d, owner: o, stop } = await owner(request, env);
  if (stop) return stop;
  const { results } = await d.prepare(
    `SELECT id, conversation_id, universe, voice, wrong, right_form AS "right", reason, reason_fr, created_at, conj_verb, conj_tense
     FROM errors WHERE owner = ? ORDER BY created_at DESC LIMIT 400`,
  ).bind(o).all();
  return json({ errors: results || [], saved: true });
}

export async function remove({ request, env, params }) {
  const { d, owner: o, stop } = await owner(request, env);
  if (stop) return stop;
  await d.prepare("DELETE FROM errors WHERE id = ? AND owner = ?").bind(params.id, o).run();
  return json({ ok: true });
}
