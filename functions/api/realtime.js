// Appel en temps réel (univers « Parler arabe ») : le professeur répond à la voix, du tac au tac.
// Le serveur donne au téléphone une clé d'appel de courte durée (la vraie clé OpenAI ne quitte jamais le serveur),
// compte les minutes d'appel (limite par jour), puis traduit et enregistre chaque échange à l'écrit.
import { MAKHARIJ } from "../../lib/voice.js";
import { identify, json } from "../../lib/auth.js";
import { safeDb, now, sha256 } from "../../lib/db.js";
import { RULES, MODES, CORRECTION, CORAN_RULES, CORAN_MODES, CORAN_TOOLS } from "../../lib/rules.js";
import { missionPrompt, MISSIONS } from "../../lib/missions.js";
import { NAMES, callClaude, knowledge, save, runTool, CORAN_LEVELS, levelOf, levelVocabulary } from "./chat.js";

const VOICES = ["cedar", "marin", "ash", "onyx", "verse", "coral", "sage", "shimmer"];

// Clé du compteur de minutes : un par personne (ou par appareil en visite) et par jour.
async function usageKey(request, who) {
  const day = new Date().toISOString().slice(0, 10);
  if (who.role === "student") return { key: day + ":" + who.id, guest: false };
  if (who.role === "teacher") return { key: day + ":teacher", guest: false };
  const ip = request.headers.get("cf-connecting-ip") || "local";
  return { key: day + ":v:" + (await sha256(ip)).slice(0, 16), guest: true };
}
// Minutes d'appel par jour. Élèves et professeur : illimité par défaut (CALL_MINUTES=30 remet une limite, 0 coupe l'appel).
// Visiteurs : 3 minutes par défaut (VISIT_CALL_MINUTES).
// Le professeur, et les élèves que le professeur a mis en « appel illimité », ne sont jamais limités.
function limitFor(env, who, guest) {
  if (who && (who.role === "teacher" || who.callUnlimited)) return Infinity;
  return limitSeconds(env, guest);
}
function limitSeconds(env, guest) {
  const v = guest ? env.VISIT_CALL_MINUTES : env.CALL_MINUTES;
  if ((v === undefined || v === "") && !guest) return Infinity;
  if (/^(illimit|unlimit|∞)/i.test(String(v || ""))) return Infinity;
  const n = v === undefined || v === "" ? 3 : Number(v);
  return Math.max(0, n || 0) * 60;
}
const left = (limit, spent) => (Number.isFinite(limit) ? Math.max(0, limit - spent) : null); // null = illimité
async function used(d, key) {
  const r = await d.prepare("SELECT seconds FROM call_usage WHERE key = ?").bind(key).first().catch(() => null);
  return r ? r.seconds : 0;
}

const LIVE = `MODE APPEL EN DIRECT (très important, prioritaire sur les règles de format écrit ci-dessus) :
- Tu parles à voix haute avec l'élève, comme au téléphone. Parle UNIQUEMENT en arabe simple, clair et entièrement vocalisé (fuṣḥā), à un rythme naturel.
- Réponses COURTES : une à trois phrases, puis laisse parler l'élève. Une seule question à la fois.
- LANGUE : tu ne prononces QUE de l'arabe. Pas de traduction, pas d'explication en français, pas de « bravo », pas de « d'accord ». Jamais d'anglais ni d'autre langue. La traduction française s'affichera à l'écrit après l'appel.
- Si l'élève te parle en français, dit qu'il ne comprend pas, ou te demande UNE fois une explication en français : tu restes en arabe. Redis plus lentement, avec des mots plus simples, un synonyme ou un exemple.
- SEULE EXCEPTION : si l'élève insiste et te demande le français une DEUXIÈME fois (deux demandes, même pas à la suite), alors tu peux expliquer en français, brièvement (une ou deux phrases), juste ce qu'il a demandé. Puis tu dis en arabe que vous reprenez en arabe, et tu continues en arabe. Pour une nouvelle demande plus tard, il faudra à nouveau qu'il la fasse deux fois.
- Pas de ligne « @@ », pas de liste, pas de titre : tout ce que tu écris est prononcé.
- Ce que tu entends passe par un téléphone, parfois avec du bruit et un réseau faible : ne corrige JAMAIS une lettre proche (خ/ح/ه، ق/ك، ع/ء، ص/س، ض/د، ط/ت، ظ/ذ/ز، ث/س) ni une fin de mot (tanwīn, voyelle finale) dont tu n'es pas absolument sûr. Au moindre doute, considère que l'élève a bien dit, ou demande-lui gentiment de répéter le mot.
- Corrections : deux fautes au plus par tour, sur le modèle « لَا نَقُولُ … بَلْ نَقُولُ … » avec une raison très courte, puis dis que c'est rangé dans son carnet d'erreurs (en variant la formule), puis continue la conversation.
- Commence l'appel par une courte salutation et une question simple pour lancer la conversation.`;

// Univers « Comprendre le Coran » au téléphone : le professeur ouvre les tafsirs avec ses outils, il ne cite jamais de mémoire.
const LIVE_CORAN = `UNIVERS « COMPRENDRE LE CORAN » — APPEL EN DIRECT :
- Tu as deux outils : trouver_verset (l'élève récite ou cite quelques mots d'un verset) et lire_tafsir (le texte exact des versets, leur contexte et l'explication des cinq tafsirs).
- Avant de lire ou d'expliquer un verset, appelle TOUJOURS lire_tafsir (ou trouver_verset d'abord si tu ne connais pas la référence). Ne récite jamais un verset de mémoire et n'invente jamais un tafsir.
- Juste avant d'appeler un outil, dis une très courte phrase pour faire patienter l'élève, en variant (exemple : « لَحْظَةً، أَفْتَحُ ٱلتَّفْسِيرَ. »).
- Quand tu lis un verset, lis EXACTEMENT le texte arabe donné par l'outil, avec toutes ses voyelles, posément et clairement, sans mélodie exagérée.
- Explique en arabe simple, par petits morceaux de deux ou trois phrases, en citant le tafsir (« قَالَ ٱلسَّعْدِيُّ… »). Puis pose une question à l'élève ou demande-lui s'il veut continuer.
- Respecte le mode choisi (express, dialogue ou approfondi) pour la longueur et la profondeur, mais au téléphone, garde toujours des tours de parole courts.
- Après un verset, propose le verset suivant en expliquant le lien entre les deux (ٱلْمُنَاسَبَةُ), comme à l'écrit.`;

const LIVE_MISSION = `Fin de mission pendant l'appel : annonce les quatre notes à voix haute, en arabe (exemple : « ٱلْمُهِمَّةُ: أَرْبَعَةٌ مِنْ خَمْسَةٍ، ٱلنَّحْوُ: ثَلَاثَةٌ مِنْ خَمْسَةٍ، ٱلتَّصْرِيفُ: أَرْبَعَةٌ مِنْ خَمْسَةٍ، ٱلطَّلَاقَةُ: خَمْسَةٌ مِنْ خَمْسَةٍ؛ ٱلْمَجْمُوعُ سِتَّةَ عَشَرَ مِنْ عِشْرِينَ »), la mention, puis un conseil. N'écris pas la ligne @@MISSION_NOTE.`;

export async function session({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  if (!env.OPENAI_API_KEY) return json({ error: "La clé OPENAI_API_KEY n'est pas configurée dans Cloudflare." }, 500);
  const body = await request.json().catch(() => ({}));
  const d = await safeDb(env);
  const { key, guest } = await usageKey(request, who);
  const limit = limitFor(env, who, guest);
  const spent = d ? await used(d, key) : 0;
  if (!limit) return json({ error: "L'appel en direct n'est pas disponible pour le moment." }, 403);
  if (spent >= limit) {
    return json({ error: `Tu as utilisé tes ${Math.round(limit / 60)} minutes d'appel d'aujourd'hui. Continue la discussion en mode normal, ou reviens demain !`, limit: true }, 429);
  }
  const teacher = VOICES.includes(body.voice) ? body.voice : "cedar";
  // L'appel en direct n'a pas toutes les voix : Omar (onyx) y prend une autre voix d'homme.
  const LIVE_VOICE = { onyx: "echo" };
  const voice = LIVE_VOICE[teacher] || teacher;
  const mission = /^mission-(\d{1,2})$/.test(String(body.mode || "")) ? Number(String(body.mode).slice(8)) : 0;
  const arOnly = (x) => String(x || "").split(/\n+/).filter((l) => (l.match(/[\u0600-\u06FF]/g) || []).length >= (l.match(/[A-Za-zÀ-ÿ]/g) || []).length).join(" ");
  const recent = Array.isArray(body.recent) ? body.recent.slice(-8).map((t) => `${t.role === "user" ? "Élève" : "Professeur"} : ${(t.role === "user" ? String(t.content || "") : arOnly(t.content)).slice(0, 400)}`).join("\n") : "";
  const coran = body.universe === "coran";
  const depth = CORAN_MODES[body.coranMode] ? body.coranMode : "dialogue";
  const instructions = [
    "RÈGLE DE L'APPEL : tu parles UNIQUEMENT en arabe (fuṣḥā vocalisée). Seule exception, détaillée plus bas : une courte explication en français quand l'élève l'a demandée deux fois. Jamais d'anglais. Les règles plus bas qui parlent de « ligne française » concernent l'écrit : à l'oral, tu les ignores.",
    ...(coran ? [CORAN_RULES, CORAN_MODES[depth], CORAN_LEVELS[levelOf(body.level)], await levelVocabulary(env, body.level), CORRECTION, LIVE_CORAN] : [RULES, CORRECTION, await knowledge(env, body.level), MODES[body.mode] || ""]),
    !coran && mission ? missionPrompt(mission).replace(/- Puis écris tout à la fin[\s\S]*$/, "") + "\n" + LIVE_MISSION : "",
    body.teacher === "f" ? "Tu es une professeure (femme) : quand tu parles de toi en arabe, utilise le féminin." : "",
    NAMES[teacher] ? `Tu t'appelles ${NAMES[teacher]}.` : "",
    recent ? "Début de la discussion avant l'appel (pour le contexte) :\n" + recent : "",
    LIVE,
    MAKHARIJ,
    "Rappel final : à voix haute, seulement de l'arabe. Le français, uniquement si l'élève l'a demandé deux fois, et brièvement.",
  ].filter(Boolean).join("\n\n");

  // On essaie le modèle choisi, puis des modèles de secours ; si les consignes sont jugées trop longues,
  // on raccourcit les textes. Le détail de l'erreur d'OpenAI est renvoyé pour comprendre un refus.
  const kn = await knowledge(env, body.level);
  const shorter = instructions.replace(kn, kn.slice(0, 15000));
  const models = [...new Set([env.REALTIME_MODEL || "gpt-realtime-2.1-mini", "gpt-realtime-mini", "gpt-realtime"])];
  let detail = "", instr = instructions;
  for (let i = 0; i < models.length + 1; i++) {
    const model = models[Math.min(i, models.length - 1)];
    const res = await fetch((env.OPENAI_BASE || "https://api.openai.com") + "/v1/realtime/client_secrets", {
      method: "POST",
      headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        expires_after: { anchor: "created_at", seconds: 120 },
        session: {
          type: "realtime",
          model,
          instructions: instr,
          ...(coran ? {
            tools: CORAN_TOOLS.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.input_schema })),
            tool_choice: "auto",
          } : {}),
          audio: {
            input: {
              transcription: {
                model: env.REALTIME_TRANSCRIBE_MODEL || "gpt-4o-transcribe", language: "ar",
                prompt: "Un élève qui apprend l'arabe parle avec son professeur. Transcris exactement ce qu'il dit, en arabe, avec ses fautes, sans corriger.",
              },
              // Bruit de la rue : réduction de bruit, et le professeur attend un peu plus avant de répondre.
              noise_reduction: { type: env.REALTIME_NOISE || "near_field" },
              turn_detection: { type: "semantic_vad", eagerness: env.REALTIME_EAGERNESS || "low" },
            },
            output: { voice },
          },
        },
      }),
    });
    if (res.ok) {
      const s = await res.json();
      return json({ key: s.value, model, remaining: left(limit, spent), limit: Number.isFinite(limit) ? limit : null });
    }
    const raw = await res.text();
    let msg = raw;
    try { const e = JSON.parse(raw).error; msg = (e && (e.message || e.code)) || raw; } catch {}
    detail = `${res.status} ${String(msg).slice(0, 300)}`;
    console.log("Erreur appel en direct", model, detail);
    if (res.status === 401 || res.status === 429) break; // clé refusée ou crédits / quota : inutile d'insister
    if (/instruction|too long|maximum|context|length/i.test(msg) && instr === instructions) { instr = shorter; i--; continue; }
  }
  return json({ error: "L'appel en direct n'a pas pu démarrer. Continue en mode normal.", detail }, 502);
}

// Le téléphone signale les secondes d'appel écoulées (pendant l'appel et en raccrochant).
export async function usage({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const body = await request.json().catch(() => ({}));
  const sec = Math.max(0, Math.min(600, Math.round(Number(body.seconds) || 0)));
  const d = await safeDb(env);
  if (!d || !sec) return json({ ok: true });
  const { key, guest } = await usageKey(request, who);
  await d.prepare("INSERT INTO call_usage (key, seconds) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET seconds = seconds + ?").bind(key, sec, sec).run();
  const limit = limitFor(env, who, guest);
  return json({ remaining: left(limit, await used(d, key)) });
}

// Un échange de l'appel : traduction française, fautes corrigées, note de mission, puis enregistrement.
function parseJson(t) {
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}
const clip = (x, n) => String(x || "").trim().slice(0, n);
export async function turn({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const body = await request.json().catch(() => ({}));
  const question = clip(body.question, 2000) || "…";
  const answer = clip(body.answer, 4000);
  if (!answer) return json({ error: "Rien à enregistrer." }, 400);
  const mission = /^mission-(\d{1,2})$/.test(String(body.mode || "")) ? Number(String(body.mode).slice(8)) : 0;
  // Une traduction fidèle compte plus que la vitesse ici : Sonnet par défaut, Haiku en secours.
  const models = [...new Set([env.CALL_TEXT_MODEL || "claude-sonnet-5-5", env.CLAUDE_MODEL || "claude-haiku-5-5"])];
  const context = Array.isArray(body.context) ? body.context.slice(-6).map((t) => `${t.role === "user" ? "Élève" : "Professeur"} : ${clip(t.content, 300)}`).join("\n") : "";
  let info = null;
  for (const model of models) try {
    const res = await callClaude(env, {
      model,
      max_tokens: 1500,
      output_config: { effort: "low" },
      ...(/haiku/.test(model) ? { thinking: { type: "disabled" } } : {}),
      system:
        "Tu reçois un échange oral d'un cours d'arabe : ce que l'élève a dit (transcrit automatiquement, il peut y avoir des fautes de l'élève ou de transcription), puis la réponse orale du professeur (en arabe). " +
        "La traduction doit être FIDÈLE, phrase par phrase, dans le même ordre : chaque phrase arabe a sa phrase française, sans rien résumer, sans rien ajouter, sans rien expliquer. " +
        "Garde les noms propres (Muḥammad, Abū Bakr, La Mecque…). Si le professeur cite ou corrige une forme arabe (« لَا نَقُولُ … بَلْ نَقُولُ … »), écris-la en translittération entre guillemets. " +
        "Réponds UNIQUEMENT par un objet JSON, sans autre texte :\n" +
        '{"fr": "traduction française fidèle et complète de la réponse du professeur, sans rien ajouter (jamais d\'anglais)", ' +
        '"erreurs": [{"faux": "ce que l\'élève a dit de faux", "juste": "la forme correcte", "raison": "la raison en arabe simple", "raison_fr": "la raison en français", "conj": null}], ' +
        '"note": null}\n' +
        "Dans « erreurs », mets seulement les fautes que le professeur a explicitement corrigées dans sa réponse (deux au plus), sinon une liste vide. " +
        'Si une faute porte sur la conjugaison d\'un verbe, remplace son « conj » null par {"verbe": "le verbe à l\'accompli, 3e personne du masculin singulier, vocalisé", "temps": "ٱلْمَاضِي, ٱلْمُضَارِعُ, ٱلْأَمْرُ, ou la même chose suivie de ٱلْمَبْنِيُّ لِلْمَجْهُولِ (le temps de la forme correcte)"}. ' +
        (mission ? 'Si le professeur annonce les notes de fin de mission, remplace null par {"mission": n, "grammaire": n, "conjugaison": n, "aisance": n} (chaque note sur 5).' : "Laisse « note » à null."),
      messages: [{ role: "user", content: (context ? `Contexte (échanges précédents, à ne pas traduire) :\n${context}\n\n---\n` : "") + `Élève : ${question}\n\nProfesseur : ${answer}` }],
    });
    if (res.ok) {
      const d = await res.json();
      info = parseJson((d.content || []).filter((b) => b.type === "text").map((b) => b.text).join(""));
      if (info && typeof info.fr === "string" && info.fr.trim()) break;
    } else console.log("Traduction de l'appel refusée", model, res.status);
  } catch (e) {
    console.log("Traduction de l'appel impossible", e && e.message);
  }
  const fr = info && typeof info.fr === "string" ? info.fr.replace(/\s*\n+\s*/g, " ").trim() : "";
  const text = answer + (fr ? "\n" + fr : "");
  const errors = (info && Array.isArray(info.erreurs) ? info.erreurs : []).slice(0, 2)
    .map((e) => ({ id: crypto.randomUUID(), wrong: clip(e.faux, 200), right: clip(e.juste, 200), reason: clip(e.raison, 300), reason_fr: clip(e.raison_fr, 300),
      ...(e.conj && e.conj.verbe && e.conj.temps ? { conj_verb: clip(e.conj.verbe, 40), conj_tense: clip(e.conj.temps, 60) } : {}) }))
    .filter((e) => e.wrong && e.right);
  let score = null;
  if (mission && info && info.note && typeof info.note === "object") {
    const n = (k) => Math.max(0, Math.min(5, Math.round(Number(info.note[k]) || 0)));
    score = { mission: n("mission"), grammaire: n("grammaire"), conjugaison: n("conjugaison"), aisance: n("aisance") };
    score.total = score.mission + score.grammaire + score.conjugaison + score.aisance;
  }
  let saved = {};
  try {
    saved = await save(env, who, { ...body, universe: body.universe === "coran" ? "coran" : "arabe" }, question, text, errors);
    if (score && saved.conversationId) {
      const d = await safeDb(env);
      if (d) await d.prepare("INSERT INTO missions_done (id, owner, mission, conversation_id, created_at, score, detail) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), who.role === "teacher" ? "teacher" : who.id, mission, saved.conversationId, now(), score.total, JSON.stringify(score)).run();
    }
  } catch (e) {
    console.log("Échange d'appel non enregistré", e && e.message);
  }
  return json({ text, errors, missionDone: score ? mission : 0, missionScore: score, ...saved });
}

// Outil du Coran demandé par le professeur pendant l'appel (trouver un verset, lire les tafsirs).
// Le téléphone le transmet ici, et renvoie la réponse au professeur.
export async function tool({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  const body = await request.json().catch(() => ({}));
  if (!CORAN_TOOLS.some((t) => t.name === body.name)) return json({ error: "Outil inconnu." }, 400);
  let input = body.input;
  if (typeof input === "string") { try { input = JSON.parse(input); } catch { input = {}; } }
  const depth = CORAN_MODES[body.coranMode] ? body.coranMode : "dialogue";
  // Au téléphone, une réponse d'outil plus courte (le professeur la relit à chaque tour).
  const out = String(await runTool(env, body.name, input || {}, depth === "approfondi" ? "dialogue" : depth));
  return json({ output: out.slice(0, depth === "express" ? 6000 : 12000) });
}

// Sous-titres pendant que l'élève enregistre un message vocal : une session de transcription en direct
// (le téléphone envoie sa voix, OpenAI renvoie le texte au fur et à mesure). Le texte définitif reste celui de /api/transcribe.
export async function listen({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  if (env.LIVE_CAPTIONS === "off") return json({ error: "Sous-titres désactivés." }, 403);
  const body = await request.json().catch(() => ({}));
  const language = body.lang === "fr" ? "fr" : "ar";
  const prompt = language === "ar" ? "Un élève qui apprend l'arabe parle en arabe classique (fuṣḥā), parfois avec des fautes et des hésitations. Transcris exactement ce qu'il dit, mot pour mot, en arabe, sans corriger et sans traduire." : "";
  const tries = [
    ...(prompt ? [{ model: env.LIVE_TRANSCRIBE_MODEL || "gpt-live-transcribe", language, prompt }] : []),
    { model: env.LIVE_TRANSCRIBE_MODEL || "gpt-live-transcribe", language },
    { model: "gpt-4o-transcribe", language, ...(prompt ? { prompt } : {}) },
    { model: "gpt-4o-mini-transcribe", language },
  ];
  let detail = "";
  for (const transcription of tries) {
    const r = await fetch((env.OPENAI_BASE || "https://api.openai.com") + "/v1/realtime/client_secrets", {
      method: "POST",
      headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        expires_after: { anchor: "created_at", seconds: 120 },
        session: {
          type: "transcription",
          audio: { input: { noise_reduction: { type: "near_field" }, transcription, turn_detection: { type: "server_vad", silence_duration_ms: 350 } } },
        },
      }),
    });
    if (r.ok) { const s = await r.json(); return json({ key: s.value, model: transcription.model }); }
    detail = r.status + " " + (await r.text()).slice(0, 200);
    console.log("Sous-titres en direct refusés", transcription.model, detail);
    if (r.status === 401 || r.status === 429) break;
  }
  return json({ error: "Sous-titres indisponibles.", detail }, 502);
}
