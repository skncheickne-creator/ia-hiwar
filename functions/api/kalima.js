// Textes Kalima (niveaux intermédiaire et avancé) : la liste, puis un texte choisi par l'élève.
import { identify, json } from "../../lib/auth.js";
import { KALIMA } from "../../lib/kalima.js";

export async function list({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  return json({ texts: KALIMA.map(({ id, type, niveau, titre_ar, titre_fr, auteur, resume }) => ({ id, type, niveau, titre_ar, titre_fr, auteur, resume })) });
}

export async function one({ request, env, params }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const t = KALIMA.find((x) => x.id === params.id);
  if (!t) return json({ error: "Texte introuvable." }, 404);
  return json({ id: t.id, type: t.type, niveau: t.niveau, titre_ar: t.titre_ar, titre_fr: t.titre_fr, auteur: t.auteur, resume: t.resume, texte: t.texte });
}

// Le texte complet (avec les corrigés d'iʿrāb) pour le professeur, retrouvé par son titre « Kalima · … ».
export function kalimaFor(title) {
  const m = /^Kalima · (.+)$/.exec(String(title || ""));
  return m ? KALIMA.find((x) => x.titre_fr === m[1]) || null : null;
}
