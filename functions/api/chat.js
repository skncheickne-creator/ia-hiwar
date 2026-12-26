// Le cerveau : envoie la conversation à Claude avec les règles et les textes étudiés.
import { identify, json } from "../../lib/auth.js";
import { plain } from "../../lib/arabic.js";
import { missionPrompt, readScore } from "../../lib/missions.js";
import { KALIMA } from "../../lib/kalima.js";
import { RULES, MODES, ATTACHED, CORAN_RULES, CORAN_TOOLS, CORAN_MODES, CORRECTION } from "../../lib/rules.js";
import { explain, findVerses } from "../../lib/coran.js";
import { allTexts } from "../../lib/knowledge.js";
import { safeDb, now } from "../../lib/db.js";

const MAX_TURNS = 30;
// Prénom du professeur selon la voix choisie dans l'app.
export const NAMES = { cedar: "يُوسُف", marin: "مَرْيَم", ash: "بِلَال", onyx: "عُمَر", verse: "إِبْرَاهِيم", coral: "خَدِيجَة", sage: "عَائِشَة", shimmer: "فَاطِمَة" };
const MAX_TOOL_ROUNDS = 3;

// Exécute un outil demandé par le professeur (univers Coran).
export async function runTool(env, name, input, depth) {
  try {
    if (name === "trouver_verset") {
      const found = await findVerses(env, String(input.mots || ""));
      if (!found.length) return "Aucun verset trouvé avec ces mots. Essaie d'autres mots, ou demande la sourate et le numéro du verset à l'élève.";
      return found.map((v) => `(${v.s}:${v.a}) ${v.ar}\n   Traduction : ${v.fr}`).join("\n");
    }
    if (name === "lire_tafsir") {
      const s = Number(input.sourate), a = Number(input.debut), b = Number(input.fin || input.debut);
      if (!Number.isInteger(s) || s < 1 || s > 114 || !Number.isInteger(a)) return "Référence invalide.";
      return await explain(env, s, a, b, depth);
    }
    return "Outil inconnu.";
  } catch (err) {
    console.log("Erreur outil", name, err && err.message);
    return "L'outil n'a pas pu répondre.";
  }
}

export async function callClaude(env, payload) {
  return fetch(env.ANTHROPIC_URL || "https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

// Mots outils anglais et français : on juge chaque ligne écrite en lettres latines.
const EN = /\b(the|and|is|are|was|were|of|to|that|this|these|those|with|which|what|who|whom|you|your|he|his|she|her|they|their|them|it|its|from|for|by|an|be|been|being|has|have|had|will|would|can|could|should|do|does|did|not|but|or|if|when|so|than|then|there|here|about|into|also|verse|verses|means|meaning|said|says|explains|teaches|reminds|god|lord|people|believers|understand|understood)\b/gi;
const FR = /\b(le|la|les|des|du|de|et|est|sont|que|qui|une|un|il|elle|ils|tu|te|toi|ce|cette|ces|dans|pour|sur|au|aux|pas|ne|se|sa|son|ses|avec|par|mais|ou|où|comme|veut|dit|signifie|verset|versets|seigneur|croyants|compris|ton|ta|tes)\b/gi;
const englishLine = (l) => {
  const en = (l.match(EN) || []).length, fr = (l.match(FR) || []).length;
  return en >= 2 && en > fr;
};
const looksEnglish = (t) => t.split("\n").some((l) => /[A-Za-z]{2}/.test(l) && englishLine(l));

// La ligne française doit traduire TOUT l'arabe. Si elle manque (réponse coupée), est en anglais
// ou est bien trop courte, on la refait à part (rare : quelques secondes de plus seulement dans ce cas).
const AR_LETTER = /[\u0621-\u064A\u0671-\u06D3]/g;
const isFrLine = (l) => (l.match(/[A-Za-zÀ-ÿœŒ]/g) || []).length > (l.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;

async function translate(env, model, arabic, fromAny = false) {
  const res = await callClaude(env, {
    model,
    max_tokens: 2000,
    output_config: { effort: "low" },
    ...(/haiku/.test(model) ? { thinking: { type: "disabled" } } : {}),
    system: fromAny ? "Traduis en français tout le texte que tu reçois, fidèlement, sans rien ajouter. Réponds uniquement par la traduction française." : "Traduis fidèlement en français TOUT le texte arabe que tu reçois, phrase par phrase, dans le même ordre, sans résumer, sans rien ajouter et sans rien omettre. Pour un verset du Coran cité, donne son sens en français. Réponds uniquement par la traduction française, en un seul paragraphe, sans commentaire. Jamais d'anglais.",
    messages: [{ role: "user", content: arabic }],
  });
  if (!res.ok) return "";
  const d = await res.json();
  return (d.content || []).filter((b) => b.type === "text").map((b) => b.text).join(" ").replace(/\s*\n+\s*/g, " ").trim();
}

// Réécrit une réponse dont la partie française dit plus que l'arabe : tout en arabe d'abord, puis la traduction.
async function arabicFirst(env, model, ar, fr) {
  const res = await callClaude(env, {
    model,
    max_tokens: 2500,
    output_config: { effort: "low" },
    ...(/haiku/.test(model) ? { thinking: { type: "disabled" } } : {}),
    system:
      "Tu réécris la réponse d'un professeur d'arabe. Sa partie française contient des informations qu'il n'a pas dites en arabe. " +
      "Écris d'abord TOUT le contenu (celui de l'arabe ET celui du français : causes de révélation, avis des tafsirs avec leurs noms, question finale) en arabe simple et entièrement vocalisé, en phrases courtes, sans rien inventer ni retirer. Garde exactement les citations du Coran. " +
      "Puis, sur une dernière ligne à part, la traduction française complète de cet arabe. Jamais d'anglais. Pas de markdown. Réponds uniquement par la réponse réécrite.",
    messages: [{ role: "user", content: "Partie arabe :\n" + ar + "\n\nPartie française :\n" + fr }],
  });
  if (!res.ok) return "";
  const d = await res.json();
  const t = (d.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  const lines = t.split("\n");
  const ar2 = lines.filter((l) => l.trim() && !isFrLine(l)).join("\n");
  const fr2 = lines.filter((l) => l.trim() && isFrLine(l)).join(" ");
  const n = (ar2.match(AR_LETTER) || []).length;
  // On garde la réécriture seulement si elle est correcte : plus d'arabe qu'avant, du français, pas d'anglais.
  if (!fr2 || looksEnglish(t) || n < (ar.match(AR_LETTER) || []).length * 1.2) return "";
  return ar2 + "\n" + fr2;
}

export async function fixTranslation(env, model, text, truncated) {
  // Un bout d'anglais glissé entre parenthèses (dans une ligne arabe, par exemple) est retiré.
  text = text.replace(/[ \t]*\(([^()]*[A-Za-z][^()]*)\)/g, (m, inner) => (englishLine(inner) || ((inner.match(EN) || []).length && !(inner.match(FR) || []).length) ? "" : m));
  let lines = text.split("\n");
  let ar = lines.filter((l) => l.trim() && !isFrLine(l)).join("\n");
  let fr = lines.filter((l) => l.trim() && isFrLine(l)).join(" ");
  if (truncated) {
    // Réponse coupée : on s'arrête à la dernière phrase arabe complète.
    const cut = Math.max(ar.lastIndexOf("."), ar.lastIndexOf("؟"), ar.lastIndexOf("!"), ar.lastIndexOf("؛"));
    if (cut > ar.length * 0.4) ar = ar.slice(0, cut + 1);
    fr = "";
  }
  const letters = (ar.match(AR_LETTER) || []).length;
  if (!letters) {
    // Réponse sans arabe : on ne garde jamais de lignes en anglais.
    if (!looksEnglish(text)) return text;
    const t = await translate(env, model, text, true).catch(() => "");
    return t && !looksEnglish(t) ? t : text;
  }
  const english = looksEnglish(fr);
  // Français bien plus long que l'arabe : il contient des informations jamais dites en arabe
  // (cause de révélation, avis des tafsirs…). On fait tout redire en arabe, puis traduire.
  if (!english && !truncated && fr.length > letters * 3.6) {
    const t = await arabicFirst(env, model, ar, fr).catch(() => "");
    if (t) return t;
  }
  const missing = !fr || english || fr.length < letters * 1.0;
  if (!missing) return text;
  for (let i = 0; i < 2; i++) {
    try {
      const t = await translate(env, model, ar);
      if (t && !looksEnglish(t)) return ar + "\n" + t;
    } catch {}
  }
  // Traduction impossible : jamais d'anglais à l'écran, on garde seulement l'arabe.
  return english || truncated ? ar : text;
}

// Faut-il obliger le professeur à lire le verset ? Oui si l'élève parle d'un verset ou d'une sourate,
// ou si le professeur annonce qu'il va le lire au lieu de le faire.
const PROMISE_FR = /je vais (d'abord |maintenant |tout de suite )?(le |la |les )?(lire|chercher|consulter|vérifier|regarder|retrouver)|laisse-moi (le |la )?(lire|chercher|consulter|vérifier)|pas (encore )?reçu|je (le |la )?cherche/i;
const PROMISE_AR = /دعني (اقرا|ابحث|اراجع|انظر)|سا(قرا|بحث|راجع)|اقرا (النص|الايه) اولا|لم (اتلق|استلم)/;
function needsTool(lastUser, data) {
  const reply = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join(" ");
  if (PROMISE_FR.test(reply) || PROMISE_AR.test(plain(reply))) return true;
  const u = plain(lastUser);
  return /اي(ه|ات)|سوره/.test(u) || /verset|sourate/i.test(lastUser) || /\d+\s*[:：]\s*\d+/.test(lastUser);
}

// Niveau choisi par l'élève : débutant (les 10 histoires), intermédiaire (al-Manfalūṭī), avancé (poésie antéislamique).
export const LEVELS = {
  debutant: "NIVEAU DE L'ÉLÈVE : DÉBUTANT. Phrases courtes et simples, vocabulaire très fréquent, surtout celui des 10 histoires. Une seule idée par phrase. Questions simples (qui, quoi, où, pourquoi). Corrige l'essentiel.",
  intermediaire: "NIVEAU DE L'ÉLÈVE : INTERMÉDIAIRE. Ses textes sont ceux d'al-Manfalūṭī (an-Naẓarāt) : prose classique, riche, autour de thèmes moraux et de société. Parle avec des phrases plus longues et un vocabulaire plus riche, relie les idées (لِأَنَّ، لٰكِنَّ، إِذَا، حَتَّى…), fais-lui donner son avis, argumenter, raconter, reformuler un passage. Explique brièvement un mot rare quand tu l'emploies.",
  avance: "NIVEAU DE L'ÉLÈVE : AVANCÉ. Ses textes sont des poèmes antéislamiques (Muʿallaqāt et grands poèmes). Parle une langue soutenue et précise, avec images et tournures classiques ; tu peux citer un vers, expliquer un mot rare, une image, une figure de style, comparer avec le Coran. Fais-le débattre, nuancer, commenter, réciter et expliquer un vers. Exige davantage dans les corrections (iʿrāb, accords, style).",
};
export const levelOf = (x) => (LEVELS[x] ? x : "debutant");
// « Comprendre le Coran » s'adapte aussi au niveau choisi.
export const CORAN_LEVELS = {
  debutant: "NIVEAU DE L'ÉLÈVE : DÉBUTANT. Arabe très simple, phrases courtes, mots fréquents. Un seul point d'explication à la fois, en citant un tafsir. La traduction française complète est essentielle. Explique un mot difficile du verset quand il le faut.",
  intermediaire: "NIVEAU DE L'ÉLÈVE : INTERMÉDIAIRE. Arabe clair et plus riche. Tu peux rapprocher deux tafsirs, expliquer quelques mots clés du verset avec leur racine, et faire reformuler le sens par l'élève.",
  avance: "NIVEAU DE L'ÉLÈVE : AVANCÉ. Arabe soutenu. Compare les tafsirs, explique la langue du verset (racines, iʿrāb utile, figures de style, choix des mots), les liens entre les versets, et attends de l'élève des réponses développées.",
};

// « Comprendre le Coran » : l'arabe des textes du niveau de l'élève, pour expliquer avec SES mots.
const arabicLines = (t) => String(t || "").split("\n").filter((l) => {
  const a = (l.match(/[\u0600-\u06FF]/g) || []).length, f = (l.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  return a > 15 && a > f * 3;
}).join("\n");
export async function levelVocabulary(env, level) {
  level = levelOf(level);
  let name, body;
  if (level === "debutant") {
    name = "les 10 histoires des compagnons (niveau débutant)";
    body = (await allTexts(env)).map((t) => `### ${t.title}\n${arabicLines(t.body)}`).join("\n\n");
  } else {
    const list = KALIMA.filter((k) => (level === "avance" ? k.type === "poesie" : k.type !== "poesie"));
    name = level === "avance" ? "les poèmes antéislamiques (niveau avancé)" : "les textes d'al-Manfalūṭī (niveau intermédiaire)";
    body = list.map((k) => `### ${k.titre_ar}\n${k.texte}`).join("\n\n");
  }
  return `VOCABULAIRE DE L'ÉLÈVE — RÈGLE : explique le Coran avec les mots de SON niveau. Voici l'arabe de ce qu'il étudie : ${name}.
- Dans tes explications en arabe (sens du verset, tafsir, questions), emploie EN PRIORITÉ les mots, les verbes et les tournures de ces textes : ce sont les mots qu'il connaît.
- Le texte du verset, lui, ne change jamais : tu le cites exactement. Ce sont tes explications qui s'adaptent.
- Quand un mot du verset ou du tafsir n'est pas dans ces textes et dépasse son niveau, explique-le avec des mots de ces textes (synonyme, courte paraphrase), et signale-le comme mot nouveau (كَلِمَةٌ جَدِيدَةٌ).
- Si un mot du verset apparaît aussi dans ses textes, fais-lui remarquer le lien (« tu connais ce mot : il est dans l'histoire de… »).

${body}`;
}

const kalimaEntry = (k) =>
  `### ${k.titre_fr} (${k.titre_ar}) — ${k.type === "poesie" ? "poème antéislamique" : k.type === "prose" ? "texte d'al-Manfalūṭī" : "texte"}${k.auteur ? ", " + k.auteur : ""}\n${k.resume}\n${k.texte}`;
const titlesOnly = (list) => list.map((t) => "- " + t).join("\n");

// Ce que le professeur garde en tête : les textes complets du niveau de l'élève, et seulement les titres des autres niveaux.
export async function knowledge(env, level) {
  level = levelOf(level);
  const stories = await allTexts(env);
  const prose = KALIMA.filter((k) => k.type !== "poesie");
  const poems = KALIMA.filter((k) => k.type === "poesie");
  const parts = [LEVELS[level]];
  if (level === "debutant") {
    parts.push(stories.length
      ? "Textes étudiés (niveau débutant) :\n\n" + stories.map((t) => `### ${t.title}\n${t.body}`).join("\n\n")
      : "Aucun texte n'a encore été ajouté. Converse avec des mots très fréquents du Coran.");
  } else {
    parts.push((level === "avance" ? "Poèmes étudiés (niveau avancé) :\n\n" + poems.map(kalimaEntry).join("\n\n")
      : "Textes étudiés (niveau intermédiaire, al-Manfalūṭī) :\n\n" + prose.map(kalimaEntry).join("\n\n")) +
      "\n\nCes textes sont étudiés en classe avec le professeur (en présentiel ou en visio). Tu es un SOUTIEN à ce cours : si l'élève en parle, réponds normalement à ses questions (sens d'un mot ou d'un passage, auteur, contexte), aide-le à réviser et à s'exprimer sur ces textes, en les citant exactement. " +
      "Ne fais pas toi-même l'étude complète du texte mot par mot et expression par expression : elle est réservée au cours. Si l'élève te la demande, dis-lui gentiment qu'elle se fait en classe, et propose de l'aider sur un point précis. " +
      "Certains textes n'ont pas toutes leurs voyelles : quand tu les cites, vocalise-les entièrement et correctement.");
  }
  const others = [];
  if (level !== "debutant" && stories.length) others.push("Histoires (niveau débutant) :\n" + titlesOnly(stories.map((t) => t.title)));
  if (level !== "intermediaire") others.push("Textes d'al-Manfalūṭī (niveau intermédiaire) :\n" + titlesOnly(prose.map((k) => `${k.titre_fr} (${k.titre_ar})`)));
  if (level !== "avance") others.push("Poèmes antéislamiques (niveau avancé) :\n" + titlesOnly(poems.map((k) => `${k.titre_fr} (${k.titre_ar}), ${k.auteur}`)));
  parts.push("Les autres niveaux de l'appli (tu n'as que leurs titres ; si l'élève veut en parler, propose-lui de changer de niveau sur l'accueil) :\n" + others.join("\n"));
  return parts.join("\n\n");
}

// Enregistre l'échange dans la discussion de l'élève (la crée si besoin). Renvoie l'identifiant de la discussion.
// Les fautes corrigées arrivent en fin de réponse, une par ligne :
// @@ERREUR: ce que l'élève a dit || la forme correcte || la raison en arabe || la raison en français
// Elles sont retirées du texte (ni affichées ni lues) et rangées dans le carnet d'erreurs.
const clip = (x, n) => String(x || "").replace(/^[«"“\s]+|[»"”\s.،]+$/g, "").slice(0, n);
// Faute de conjugaison : « CONJ أَعَادَ / ٱلْمُضَارِعُ » (le verbe à l'accompli, puis le temps de la forme correcte).
export function readConj(x) {
  const m = /CONJ\s*:?\s*([^/|\n]{1,40})\/([^|\n]{1,60})/i.exec(String(x || ""));
  return m ? { conj_verb: clip(m[1], 40), conj_tense: clip(m[2], 60) } : {};
}
export function takeErrors(text) {
  const found = [];
  text = text.replace(/^[ \t]*@@\s*ERREUR\s*:?(.*)$/gim, (m, rest) => {
    const [wrong, right, reason, reasonFr, conj] = rest.split("||");
    if (clip(wrong, 200) && clip(right, 200)) found.push({ wrong: clip(wrong, 200), right: clip(right, 200), reason: clip(reason, 300), reason_fr: clip(reasonFr, 300), ...readConj(conj) });
    return "";
  }).replace(/\n{3,}/g, "\n\n").trim();
  if (!found.length) {
    // Secours : la correction suit le modèle « لَا نَقُولُ … بَلْ نَقُولُ … لِأَنَّ … ».
    const re = /لَ?ا\s*نَ?قُ?و?لُ?\s*:?\s*«?([^»،\n]{1,120}?)»?\s*[،,]?\s*بَ?لْ?\s*نَ?قُ?و?لُ?\s*:?\s*«?([^»،.\n]{1,120}?)»?\s*(?:[،,]\s*(لِ?أَ?نَّ?[^.\n]{1,200}))?[.\n]/g;
    let m;
    while ((m = re.exec(text)) && found.length < 2) found.push({ wrong: clip(m[1], 200), right: clip(m[2], 200), reason: clip(m[3], 300), reason_fr: "" });
  }
  return { text, errors: found.slice(0, 2).map((e) => ({ id: crypto.randomUUID(), ...e })) };
}

export async function save(env, who, body, question, answer, errs = []) {
  if (who.role !== "student" && who.role !== "teacher") return {};
  const owner = who.role === "teacher" ? "teacher" : who.id;
  const d = await safeDb(env);
  if (!d) return {};
  const t = now();
  let id = typeof body.conversationId === "string" ? body.conversationId : null;
  if (id) {
    const own = await d.prepare("SELECT id FROM conversations WHERE id = ? AND student_id = ?").bind(id, owner).first();
    if (!own) id = null;
  }
  const att = body.attached && typeof body.attached.body === "string" ? body.attached : null;
  if (!id) {
    id = crypto.randomUUID();
    const title = (att && att.title) || question.replace(/\s+/g, " ").slice(0, 70);
    await d.prepare(
      "INSERT INTO conversations (id, student_id, title, mode, attached_title, attached_body, created_at, updated_at, universe) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(id, owner, title, body.mode || null, att ? String(att.title || "").slice(0, 120) : null, att ? att.body.slice(0, 20000) : null, t, t, body.universe === "coran" ? "coran" : "arabe").run();
  } else if (att) {
    await d.prepare("UPDATE conversations SET attached_title = ?, attached_body = ? WHERE id = ?")
      .bind(String(att.title || "").slice(0, 120), att.body.slice(0, 20000), id).run();
  }
  // Photo ou fichier envoyé avec ce message : gardé pour l'« espace médias » de la discussion.
  const m = body.media && typeof body.media === "object" ? body.media : null;
  if (m) {
    const thumb = typeof m.thumb === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(m.thumb) && m.thumb.length < 400000 ? m.thumb : null;
    await d.prepare("INSERT INTO media (id, conversation_id, kind, title, name, thumb, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), id, m.kind === "photo" ? "photo" : "file", String(m.title || "").slice(0, 120), String(m.name || "").slice(0, 120), thumb, att ? att.body.slice(0, 20000) : String(m.body || "").slice(0, 20000), t)
      .run().catch((e) => console.log("Média non enregistré", e && e.message));
  }
  const [u, a] = await d.batch([
    d.prepare("INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, 'user', ?, ?) RETURNING id").bind(id, question, t),
    d.prepare("INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, 'assistant', ?, ?) RETURNING id").bind(id, answer, t),
    d.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").bind(t, id),
    ...errs.map((e) => d.prepare("INSERT INTO errors (id, owner, conversation_id, universe, voice, wrong, right_form, reason, reason_fr, created_at, conj_verb, conj_tense) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(e.id || crypto.randomUUID(), owner, id, body.universe === "coran" ? "coran" : "arabe", typeof body.voice === "string" ? body.voice.slice(0, 20) : null, e.wrong, e.right, e.reason, e.reason_fr, t, e.conj_verb || null, e.conj_tense || null)),
  ]);
  return {
    conversationId: id,
    userMessageId: u.results && u.results[0] ? u.results[0].id : null,
    assistantMessageId: a.results && a.results[0] ? a.results[0].id : null,
  };
}

export async function onRequestPost({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  if (!env.ANTHROPIC_API_KEY) return json({ error: "La clé ANTHROPIC_API_KEY n'est pas configurée dans Cloudflare." }, 500);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Requête invalide." }, 400); }

  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }))
    .slice(-MAX_TURNS);
  while (messages.length && messages[0].role !== "user") messages.shift();
  // Message dicté à la voix : le professeur le sait, et ne corrige pas ce que la reconnaissance vocale a pu mal entendre.
  const question = messages.length ? messages[messages.length - 1].content : "";
  if (body.spoken && messages.length && messages[messages.length - 1].role === "user") {
    const last = messages[messages.length - 1];
    messages[messages.length - 1] = { ...last, content: "[message vocal] " + last.content };
  }
  if (!messages.length || messages[messages.length - 1].role !== "user") return json({ error: "Le dernier message doit venir de l'élève." }, 400);

  const att = body.attached && typeof body.attached.body === "string" && body.attached.body.trim() ? body.attached : null;
  const attachedBlock = att ? `${ATTACHED}\n\nTitre : ${String(att.title || "Texte de l'élève").slice(0, 120)}\n${att.body.slice(0, 15000)}` : "";
  const attPart = attachedBlock ? [{ type: "text", text: attachedBlock }] : [];
  const missionN = /^mission-(\d{1,2})$/.test(String(body.mode || "")) ? Number(String(body.mode).slice(8)) : 0;
  const mode = (MODES[body.mode] ? "\n\n" + MODES[body.mode] : "") + (missionN ? "\n\n" + missionPrompt(missionN) : "") +
    (body.teacher === "f" ? "\n\nTu es une professeure (femme) : quand tu parles de toi en arabe, utilise le féminin (مُعَلِّمَتُكَ، أَنَا سَعِيدَةٌ…)." : "") +
    (NAMES[body.voice] ? `\n\nTu t'appelles ${NAMES[body.voice]}. Si l'élève te demande ton nom, ou quand tu te présentes au début de la discussion, dis-le en arabe.` : "");
  const model = env.CLAUDE_MODEL || "claude-haiku-5-5";
  // Réponse orale rapide : pas de longue réflexion avant de répondre.
  const thinking = /haiku/.test(model) ? { type: "disabled" } : /sonnet-5-5/.test(model) ? { type: "between_tools" } : undefined;

  const coran = body.universe === "coran";
  const depth = CORAN_MODES[body.coranMode] ? body.coranMode : "dialogue";
  // Avec Sonnet, la réflexion entre deux lectures d'outils compte dans max_tokens : on laisse de la marge
  // (seuls les mots réellement écrits sont payés). La longueur des réponses reste fixée par le mode.
  const roomy = !/haiku/.test(model);
  const maxTokens = !coran ? 2000 : depth === "express" ? (roomy ? 3000 : 1000) : depth === "approfondi" ? (roomy ? 6000 : 3500) : (roomy ? 4000 : 1800);
  const system = coran
    ? [
        { type: "text", text: CORAN_RULES + "\n\n" + CORRECTION + "\n\n" + (await levelVocabulary(env, body.level)), cache_control: { type: "ephemeral" } },
        { type: "text", text: CORAN_MODES[depth] + "\n\n" + CORAN_LEVELS[levelOf(body.level)] },
        ...attPart,
        ...(mode ? [{ type: "text", text: mode }] : []),
      ]
    : [
        // Les règles et les textes sont mis en cache : ils coûtent beaucoup moins cher à partir du 2e message.
        { type: "text", text: RULES + "\n\n" + CORRECTION + "\n\n" + (await knowledge(env, body.level)), cache_control: { type: "ephemeral" } },
        ...attPart,
        ...(mode ? [{ type: "text", text: mode }] : []),
      ];
  // Rappel placé en dernier : c'est ce que le modèle lit juste avant d'écrire.
  system.push({ type: "text", text: "NATUREL : réponds comme un humain dans une vraie discussion, directement, sans jamais annoncer que tu vas lire, écouter, chercher ou analyser quoi que ce soit, et sans parler de racines ou de grammaire si l'élève ne l'a pas demandé (sauf pour corriger une faute). LANGUE : tu écris uniquement en arabe et en français. Jamais un seul mot d'anglais, même pour traduire, même si les sources ou l'élève en utilisent. La dernière ligne est la traduction EN FRANÇAIS de tout ce que tu as dit en arabe." });
  const convo = [...messages];
  const lastUser = String(question || "");
  let res, data, toolsUsed = false, forced = false, forceNow = false;
  for (let round = 0; ; round++) {
    const useTools = coran && round < MAX_TOOL_ROUNDS;
    res = await callClaude(env, {
      model,
      max_tokens: maxTokens,
      output_config: { effort: "low" },
      ...(forceNow ? { thinking: { type: "disabled" } } : thinking ? { thinking } : {}),
      system,
      ...(coran ? { tools: CORAN_TOOLS, ...(!useTools ? { tool_choice: { type: "none" } } : forceNow ? { tool_choice: { type: "any" } } : {}) } : {}),
      messages: convo,
    });
    if (!res.ok) break;
    data = await res.json();
    forceNow = false;
    // Le professeur répond sans avoir lu le verset (« je vais d'abord lire le verset… ») : on l'oblige à le lire.
    if (useTools && !toolsUsed && !forced && data.stop_reason !== "tool_use" && needsTool(lastUser, data)) {
      forced = true; forceNow = true; round--; continue;
    }
    if (data.stop_reason !== "tool_use" || !useTools) break;
    toolsUsed = true;
    // Le professeur a demandé un verset ou un tafsir : on lui donne la réponse, puis il continue.
    const calls = (data.content || []).filter((c) => c.type === "tool_use");
    convo.push({ role: "assistant", content: data.content });
    convo.push({
      role: "user",
      content: await Promise.all(calls.map(async (c) => ({ type: "tool_result", tool_use_id: c.id, content: await runTool(env, c.name, c.input || {}, depth) }))),
    });
  }

  if (!res.ok) {
    const detail = await res.text();
    console.log("Erreur Claude", res.status, detail);
    if (res.status === 401) return json({ error: "La clé API Claude est refusée. Vérifiez-la dans Cloudflare." }, 502);
    if (res.status === 400 && /credit/i.test(detail)) return json({ error: "Le professeur n'a plus de crédits. Rechargez le compte Claude." }, 502);
    if (res.status === 429) return json({ error: "Trop de demandes en même temps. Réessayez dans un instant." }, 502);
    return json({ error: "Le professeur ne répond pas pour le moment. Réessayez." }, 502);
  }

  let text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  // Réponse vide (réflexion trop longue, ou plus de tours d'outils) : on redemande une fois, sans réflexion ni outil,
  // avec ce que le professeur a déjà lu dans les tafsirs.
  if (!text) {
    console.log("Réponse vide de Claude, nouvel essai", data.stop_reason, JSON.stringify(data.usage));
    const retry = await callClaude(env, {
      model,
      max_tokens: Math.max(maxTokens, 3000),
      output_config: { effort: "low" },
      thinking: { type: "disabled" },
      system,
      ...(coran ? { tools: CORAN_TOOLS, tool_choice: { type: "none" } } : {}),
      messages: convo,
    }).catch(() => null);
    if (retry && retry.ok) {
      data = await retry.json();
      text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    }
  }
  const taken = takeErrors(text);
  text = taken.text;
  // Fin de mission : la ligne de note cachée est retirée, et la note est comptée (barème sur 20).
  const score = missionN ? readScore(text) : null;
  const missionDone = !!score;
  text = text.replace(/^[ \t]*@@\s*MISSION_(REUSSIE|NOTE).*$/gim, "").trim();
  if (text) text = await fixTranslation(env, model, text, data.stop_reason === "max_tokens");
  if (!text) {
    console.log("Réponse vide de Claude", data.stop_reason, JSON.stringify(data.usage));
    return json({ error: "Le professeur n'a pas su répondre cette fois. Renvoie ton message." }, 502);
  }
  let saved = {};
  try {
    saved = await save(env, who, body, question, text, taken.errors);
    if (missionDone && saved.conversationId) {
      const d = await safeDb(env);
      if (d) await d.prepare("INSERT INTO missions_done (id, owner, mission, conversation_id, created_at, score, detail) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), who.role === "teacher" ? "teacher" : who.id, missionN, saved.conversationId, now(), score.total, JSON.stringify(score)).run();
    }
  } catch (err) {
    console.log("Discussion non enregistrée", err && err.message);
  }
  return json({ text, errors: taken.errors, missionDone: missionDone ? missionN : 0, missionScore: score, ...saved });
}
