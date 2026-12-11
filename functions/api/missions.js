// Missions Mutakallim : la liste, et celles que l'élève a réussies.
import { identify, json } from "../../lib/auth.js";
import { safeDb } from "../../lib/db.js";
import { MISSIONS } from "../../lib/missions.js";

export async function list({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const missions = MISSIONS.map(({ n, lvl, t, f, task }) => ({ n, lvl, t, f, task }));
  let done = [], saved = false;
  if (who.role === "student" || who.role === "teacher") {
    const d = await safeDb(env);
    if (d) {
      saved = true;
      // Meilleure note de chaque mission (une note manquante = ancienne réussite, comptée sans points).
      const { results } = await d.prepare("SELECT mission, MAX(COALESCE(score, -1)) AS best, COUNT(*) AS tries, MIN(created_at) AS at FROM missions_done WHERE owner = ? GROUP BY mission")
        .bind(who.role === "teacher" ? "teacher" : who.id).all().catch(() => ({ results: [] }));
      done = (results || []).map((r) => ({ n: r.mission, best: r.best < 0 ? null : r.best, tries: r.tries, at: r.at }));
    }
  }
  return json({ missions, done, saved });
}
