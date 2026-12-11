// Boîte à outils du Sarf : le tableau de conjugaison d'un verbe à un temps, pour le carnet d'erreurs.
// Fait une seule fois par verbe et par temps, puis gardé pour tous les élèves (table conj_cache).
import { identify, json } from "../../lib/auth.js";
import { safeDb, now } from "../../lib/db.js";
import { callClaude } from "./chat.js";

const clean = (x, n) => String(x || "").replace(/[«»"“”]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const bare = (x) => x.replace(/[ً-ٰٟـ]/g, "").replace(/[ٱأإآ]/g, "ا");

function parse(t) {
  try {
    const d = JSON.parse(String(t).slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const rows = (Array.isArray(d.lignes) ? d.lignes : [])
      .map((r) => ({ p: clean(r.pronom, 20), f: clean(r.forme, 40), fr: clean(r.fr, 40) }))
      .filter((r) => r.p && r.f);
    if (rows.length < 5 || rows.length > 14) return null;
    return { verb: clean(d.verbe, 40), meaning: clean(d.sens, 80), tense: clean(d.temps, 60), tense_fr: clean(d.temps_fr, 60), rows };
  } catch {
    return null;
  }
}

export async function table({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const body = await request.json().catch(() => ({}));
  const verb = clean(body.verb, 40), tense = clean(body.tense, 60);
  if (!verb || !tense) return json({ error: "Verbe ou temps manquant." }, 400);
  const key = bare(verb) + "|" + bare(tense);
  const d = await safeDb(env);
  if (d) {
    const hit = await d.prepare("SELECT data FROM conj_cache WHERE key = ?").bind(key).first().catch(() => null);
    if (hit) return json(JSON.parse(hit.data));
  }
  const ask = (model) => callClaude(env, {
    model,
    max_tokens: 1500,
    system:
      "Tu es un professeur de ṣarf (conjugaison arabe) très rigoureux. On te donne un verbe arabe (accompli, 3e personne du masculin singulier) et un temps. " +
      "Donne sa conjugaison complète à ce temps, chaque forme ENTIÈREMENT vocalisée (toutes les ḥarakāt, šadda et sukūn), avec le pronom vocalisé. " +
      "Ordre des pronoms pour l'accompli et l'inaccompli (14 lignes) : أَنَا، نَحْنُ، أَنْتَ، أَنْتِ، أَنْتُمَا، أَنْتُمْ، أَنْتُنَّ، هُوَ، هِيَ، هُمَا (masculin)، هُمَا (féminin)، هُمْ، هُنَّ. " +
      "Pour هُمَا, écris « هُمَا » dans pronom et précise masculin/féminin dans fr. Pour l'impératif (5 lignes) : أَنْتَ، أَنْتِ، أَنْتُمَا، أَنْتُمْ، أَنْتُنَّ. " +
      "Au passif, conjugue la forme passive. Réponds UNIQUEMENT par un objet JSON, sans autre texte :\n" +
      '{"verbe": "le verbe vocalisé", "sens": "son sens en français (quelques mots)", "temps": "le temps en arabe vocalisé", "temps_fr": "le temps en français", ' +
      '"lignes": [{"pronom": "أَنَا", "forme": "la forme conjuguée", "fr": "je"}]}',
    messages: [{ role: "user", content: `Verbe : ${verb}\nTemps : ${tense}` }],
  });
  let data = null;
  for (const model of [env.CONJ_MODEL || "claude-sonnet-5-5", env.CLAUDE_MODEL || "claude-haiku-5-5"]) {
    try {
      const res = await ask(model);
      if (!res.ok) { console.log("Conjugaison impossible", model, res.status, (await res.text()).slice(0, 300)); continue; }
      const r = await res.json();
      data = parse((r.content || []).filter((b) => b.type === "text").map((b) => b.text).join(""));
      if (data) break;
    } catch (e) {
      console.log("Conjugaison impossible", e && e.message);
    }
  }
  if (!data) return json({ error: "Le tableau de conjugaison n'a pas pu être préparé. Réessaie dans un instant." }, 502);
  if (d) await d.prepare("INSERT OR REPLACE INTO conj_cache (key, data, created_at) VALUES (?, ?, ?)").bind(key, JSON.stringify(data), now()).run().catch(() => {});
  return json(data);
}
