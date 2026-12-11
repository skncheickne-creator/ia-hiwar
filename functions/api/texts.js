// Qui est connecté, et quels textes le professeur connaît (titres seulement).
import { identify, json } from "../../lib/auth.js";
import { allTexts } from "../../lib/knowledge.js";
import { safeDb } from "../../lib/db.js";

export async function onRequestGet({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const texts = await allTexts(env);
  const d = await safeDb(env);
  return json({
    titles: texts.map((t) => t.title),
    role: who.role,
    name: who.name || "",
    expires: who.expires || null,
    saving: (who.role === "student" || who.role === "teacher") && !!d,
    database: !!d,
  });
}
