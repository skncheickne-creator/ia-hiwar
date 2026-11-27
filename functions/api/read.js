// Lit le texte d'une photo ou d'un PDF avec Claude, et le renvoie vocalisé.
// La page envoie le fichier déjà encodé (base64) : le serveur le transmet sans le décoder.
import { identify, json } from "../../lib/auth.js";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"];
const MAX_CHARS = 14_000_000; // ≈ 10 Mo de fichier

const PROMPT = `Recopie fidèlement TOUT le texte de ce document, dans l'ordre de lecture, en gardant les retours à la ligne entre les phrases et les paragraphes.
- Pour le texte arabe : garde exactement les mots, et ajoute toutes les voyelles (harakāt) s'il en manque.
- Si une partie est en français, recopie-la telle quelle.
- Ignore les numéros de page, en-têtes, pieds de page et légendes sans intérêt.
- Si tu ne vois aucun texte lisible, réponds seulement : AUCUN_TEXTE
Réponds avec ce format exact, sans rien d'autre :
TITRE: (un titre court pour ce texte, en arabe ou en français)
(le texte)`;

export async function onRequestPost({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  if (!env.ANTHROPIC_API_KEY) return json({ error: "La clé ANTHROPIC_API_KEY n'est pas configurée dans Cloudflare." }, 500);

  const type = (request.headers.get("x-media-type") || "").toLowerCase();
  if (!TYPES.includes(type)) return json({ error: "Format non pris en charge. Utilise une photo (JPEG, PNG) ou un PDF." }, 415);
  const data = await request.text();
  if (!data) return json({ error: "Fichier vide." }, 400);
  if (data.length > MAX_CHARS) return json({ error: "Fichier trop lourd (10 Mo maximum)." }, 413);

  // Du base64 ne contient jamais de guillemet ni de barre oblique inverse (vérification rapide).
  if (data.indexOf('"') !== -1 || data.indexOf("\\") !== -1 || /[^A-Za-z0-9+/=]/.test(data.slice(0, 4000))) {
    return json({ error: "Fichier illisible." }, 400);
  }
  const block = type === "application/pdf"
    ? `{"type":"document","source":{"type":"base64","media_type":"application/pdf","data":"${data}"}}`
    : `{"type":"image","source":{"type":"base64","media_type":"${type}","data":"${data}"}}`;

  // Corps construit par concaténation pour ne pas recopier le fichier en mémoire.
  const model = env.READ_MODEL || env.CLAUDE_MODEL || "claude-haiku-5-5";
  // Pas de réflexion silencieuse : toute la place va au texte recopié.
  const thinking = /haiku/.test(model) ? `"thinking":{"type":"disabled"},` : "";
  const payload =
    `{"model":${JSON.stringify(model)},"max_tokens":8000,${thinking}"output_config":{"effort":"low"},` +
    `"messages":[{"role":"user","content":[${block},{"type":"text","text":${JSON.stringify(PROMPT)}}]}]}`;

  const res = await fetch(env.ANTHROPIC_URL || "https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: payload,
  });
  if (!res.ok) {
    const detail = await res.text();
    console.log("Erreur lecture de texte", res.status, detail.slice(0, 500));
    if (res.status === 400 && /credit/i.test(detail)) return json({ error: "Plus de crédits sur le compte Claude." }, 502);
    if (res.status === 413 || /too large|exceeds/i.test(detail)) return json({ error: "Fichier trop lourd ou trop long à lire." }, 413);
    return json({ error: "Je n'ai pas pu lire ce fichier. Essaie avec une photo plus nette." }, 502);
  }
  const out = await res.json();
  const raw = (out.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  if (!raw || /^AUCUN_TEXTE/.test(raw)) return json({ error: "Je ne vois pas de texte lisible. Prends la photo de plus près, bien éclairée." }, 422);
  const m = raw.match(/^TITRE\s*:\s*(.+)\n([\s\S]*)$/);
  const title = (m ? m[1] : "Texte").replace(/[*#_`]/g, "").trim().slice(0, 120);
  const body = (m ? m[2] : raw).trim();
  return json({ title, body, truncated: out.stop_reason === "max_tokens" });
}
