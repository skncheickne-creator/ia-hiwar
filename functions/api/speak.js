// La bouche : lit la réponse du professeur à voix haute (OpenAI).
import { identify, json } from "../../lib/auth.js";
import { speakRealtime, toWav, likeness, letterCount, foreign, stutter, LIVE_VOICE, MAKHARIJ } from "../../lib/voice.js";

// Voix proposées dans l'app (le reste est refusé).
const VOICES = ["cedar", "marin", "ash", "onyx", "verse", "coral", "sage", "shimmer"];

const STYLE =
  "Tu es un professeur d'arabe chaleureux qui discute avec un élève, comme une vraie personne et non comme un robot. " +
  "Parle avec un débit naturel de conversation, ni lent ni pressé, avec une intonation vivante, des pauses naturelles et un ton souriant et encourageant. " +
  "Lis l'arabe en arabe classique (fuṣḥā) en prononçant toutes les voyelles et toutes les lettres correctement. " +
  "Tout le texte est en arabe : prononce-le uniquement en arabe, avec un accent arabe, jamais avec une prononciation française. " +
  "Les noms de lettres (كَافٌ، تَاءٌ، بَاءٌ…) se disent en arabe. " + MAKHARIJ;

// Rythme choisi par l'élève (réglage « Vitesse de parole ») : la voix parle elle-même plus vite ou plus
// lentement, ce qui garde une voix naturelle (accélérer le son la rendrait aiguë).
const PACE = {
  "tres-lent": "Rythme : lent et très distinct, en articulant chaque mot avec de petites pauses, pour un élève débutant.",
  lent: "Rythme : un peu plus lent qu'une conversation normale, bien articulé.",
  normal: "",
  rapide: "Rythme : vif et fluide, un peu plus rapide qu'une conversation normale.",
  "tres-rapide": "Rythme : rapide, comme un locuteur natif qui parle vite, tout en restant clair.",
};

// Lettres isolées (ex. la racine « ك - ت - ب ») : on écrit le nom arabe de chaque lettre,
// sinon la voix les épelle parfois à la française.
const LETTER_NAMES = {
  "ا": "أَلِفٌ", "ى": "أَلِفٌ", "ء": "هَمْزَةٌ", "أ": "هَمْزَةٌ", "إ": "هَمْزَةٌ", "ؤ": "هَمْزَةٌ", "ئ": "هَمْزَةٌ", "آ": "هَمْزَةٌ",
  "ب": "بَاءٌ", "ت": "تَاءٌ", "ة": "تَاءٌ", "ث": "ثَاءٌ", "ج": "جِيمٌ", "ح": "حَاءٌ", "خ": "خَاءٌ", "د": "دَالٌ", "ذ": "ذَالٌ",
  "ر": "رَاءٌ", "ز": "زَايٌ", "س": "سِينٌ", "ش": "شِينٌ", "ص": "صَادٌ", "ض": "ضَادٌ", "ط": "طَاءٌ", "ظ": "ظَاءٌ",
  "ع": "عَيْنٌ", "غ": "غَيْنٌ", "ف": "فَاءٌ", "ق": "قَافٌ", "ك": "كَافٌ", "ل": "لَامٌ", "م": "مِيمٌ", "ن": "نُونٌ",
  "ه": "هَاءٌ", "و": "وَاوٌ", "ي": "يَاءٌ",
};
const LT = "[\u0621-\u063A\u0641-\u064A]", HR = "[\u064B-\u0652\u0670]*";
const ISOLATED = new RegExp(`(?<![\u0621-\u063A\u0641-\u064A\u064B-\u0652\u0670])${LT}${HR}(?:(?:\\s*[-–—ـ،,/.]\\s*|\\s+)${LT}${HR}){1,5}(?![\u0621-\u063A\u0641-\u064A\u064B-\u0652\u0670])`, "g");
export function spellLetters(t) {
  return t.replace(ISOLATED, (m) => (m.match(/[\u0621-\u063A\u0641-\u064A]/g) || []).map((c) => LETTER_NAMES[c] || c).join("، "));
}

// Ne garde que l'arabe : l'aide en français reste affichée à l'écran mais n'est pas lue.
const AR = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const count = (t, re) => (t.match(re) || []).length;
// Un passage surtout en français (même s'il cite un mot arabe) n'est pas lu.
const mostlyArabic = (t) => count(t, /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) >= count(t, /[A-Za-zÀ-ÿœŒ]/g);
const LATIN_RUN = /[A-Za-zÀ-ÖØ-öø-ÿœŒ0-9'’«»"“”][A-Za-zÀ-ÖØ-öø-ÿœŒ0-9'’«»"“” ,;:!?.()\-–—]*/g;
// Écriture ʿuthmānī → écriture courante, pour que la voix lise bien les versets cités.
function readable(t) {
  return t
    .replace(/\u06E1/g, "\u0652") // petit sukūn coranique → sukūn
    .replace(/[\u08F0]/g, "\u064B").replace(/[\u08F1\u065E]/g, "\u064C").replace(/[\u08F2]/g, "\u064D") // tanwīn ouverts
    .replace(/\u0671/g, "\u0627") // alif waṣla → alif
    .replace(/[\u06D6-\u06DC\u06DE-\u06E0\u06E2-\u06E8\u06EA-\u06ED]/g, ""); // signes de pause et de lecture
}
export function arabicOnly(t) {
  return readable(t)
    .replace(/✓/g, "")
    .replace(/\([^()]*[A-Za-zÀ-ÿ][^()]*\)/g, " ") // (sens en français)
    .split(/\n+/)
    .map((line) =>
      line
        .split(/(?<=[.!?؟؛:])\s+/)
        .filter((seg) => AR.test(seg) && mostlyArabic(seg))
        .map((seg) => seg.replace(LATIN_RUN, " "))
        .join(" "),
    )
    .filter((line) => AR.test(line) && mostlyArabic(line))
    .join("\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\s+([،؟!.])/g, "$1")
    .trim();
}

// Retire une phrase déjà dite plus haut dans la même réponse (la voix ne la répète pas).
const bare = (t) => t.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED.,،؟!:؛\s]/g, "");
export function noRepeat(t) {
  const seen = new Set();
  return t
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?؟؛])\s+/)
        .filter((seg) => {
          const k = bare(seg);
          if (k.length < 8) return true;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        })
        .join(" "),
    )
    .filter((l) => l.trim())
    .join("\n");
}

// Retire l'étiquette ID3 du début et la trame « Xing/Info » qui annonce la durée d'un seul morceau : sinon certains téléphones s'arrêteraient à la fin du 1er morceau.
const BITRATES = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
export function bareMp3(b, dropInfoFrame = true) {
  let o = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
    o = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f));
  }
  while (o + 4 < b.length && !(b[o] === 0xff && (b[o + 1] & 0xe0) === 0xe0)) o++;
  if (o + 4 >= b.length) return b;
  const ver = (b[o + 1] >> 3) & 3; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
  const br = (BITRATES[ver === 3 ? 1 : 2] || [])[b[o + 2] >> 4];
  const sr = (RATES[ver] || [])[(b[o + 2] >> 2) & 3];
  const pad = (b[o + 2] >> 1) & 1;
  if (dropInfoFrame && br && sr) {
    const len = Math.floor(((ver === 3 ? 144 : 72) * br * 1000) / sr) + pad;
    const head = String.fromCharCode(...b.subarray(o, Math.min(o + 64, b.length)));
    if (/Xing|Info|VBRI/.test(head)) o += len;
  }
  return b.subarray(o);
}

// Découpe un long texte en morceaux d'environ 450 caractères, aux fins de phrase.
// Plusieurs petits morceaux lus en parallèle : la voix arrive plus vite et ne se met pas à répéter.
function chunks(t, size = 450) {
  // Phrases ; une phrase trop longue est coupée aux virgules, puis aux espaces.
  const parts = t.split(/(?<=[.!?؟؛\n])\s*/).flatMap((p) => {
    if (p.length <= size) return [p];
    const words = p.split(/(?<=،)\s*|\s+/);
    const out = [];
    let cur = "";
    for (const w of words) {
      if (cur && (cur + " " + w).length > size) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w;
    }
    if (cur) out.push(cur);
    return out;
  });
  const out = [];
  let cur = "";
  for (const p of parts) {
    if (cur && (cur + " " + p).length > size) { out.push(cur.trim()); cur = p; }
    else cur = cur ? cur + " " + p : p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export async function onRequestPost({ request, env }) {
  const who = await identify(request, env);
  if (who instanceof Response) return who;
  if (!env.OPENAI_API_KEY) return json({ error: "La clé OPENAI_API_KEY n'est pas configurée dans Cloudflare." }, 500);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Requête invalide." }, 400); }
  const text = typeof body.text === "string" ? arabicOnly(body.text).slice(0, 2400) : "";
  if (!text) return new Response(null, { status: 204 }); // rien en arabe : pas de son

  const voice = VOICES.includes(body.voice) ? body.voice : env.TTS_VOICE || "cedar";
  // Pour que la voix commence vite : le téléphone demande d'abord la première phrase seule (part = "first"),
  // et en même temps la suite (part = "rest"). Il joue la première dès qu'elle arrive.
  const clean = noRepeat(spellLetters(text));
  let pieces;
  if (body.part === "first" || body.part === "rest") {
    const m = clean.match(/^[\s\S]{20,200}?[.!?؟。\n]+(?=\s|$)/);
    const first = (m ? m[0] : chunks(clean, 200)[0] || "").trim();
    const rest = clean.slice(clean.indexOf(first) + first.length).trim();
    // Morceaux courts pour la voix temps réel : elle dérape moins (répétitions, ajouts) sur une ou deux phrases.
    pieces = body.part === "first" ? [first].filter(Boolean) : chunks(rest, env.VOICE_ENGINE === "speech" ? 450 : 240).slice(0, 10);
    if (!pieces.length || !/[\u0600-\u06FF]/.test(pieces.join(""))) return new Response(null, { status: 204 });
  } else pieces = chunks(clean, env.VOICE_ENGINE === "speech" ? 450 : 240).slice(0, 10);

  // Voix principale : le modèle temps réel (gpt-realtime-2.1-mini). Si elle n'a pas lu le texte tel quel
  // (elle a répondu au lieu de lire), on recommence une fois. VOICE_ENGINE=speech garde l'ancienne voix.
  if (env.VOICE_ENGINE !== "speech") {
    try {
      const rt = LIVE_VOICE[voice] || voice;
      // Une lecture est bonne si elle ressemble au texte ET n'est pas beaucoup plus longue (sinon la voix a répété ou ajouté).
      // Une lecture est bonne si elle ressemble au texte, n'est pas plus longue (pas de phrase ajoutée),
      // ne contient aucun mot d'une autre langue et ne répète pas des mots (« bégaiement »). Sinon : jusqu'à 3 essais.
      const NOTE = [
        "",
        " ATTENTION : la fois précédente, ta lecture n'était pas fidèle (mot répété, phrase ajoutée ou mot dans une autre langue). Lis le texte UNE SEULE FOIS, mot pour mot, uniquement en arabe, puis arrête-toi.",
        " DERNIER ESSAI : lis lentement et posément, mot après mot, sans jamais répéter un mot, sans rien ajouter, sans aucun mot de français ni d'une autre langue.",
      ];
      const one = async (input) => {
        const n = letterCount(input);
        let best = null;
        for (let i = 0; i < 3; i++) {
          const r = await speakRealtime(env, input, rt, STYLE + NOTE[i]);
          const said = letterCount(r.said);
          const tooLong = r.looped || (said > 0 && n > 0 && said > n * 1.35);
          // Son bien plus long que ce qui a été dit : la voix a hésité ou répété des syllabes.
          const slow = said > 0 && r.pcm.length / 24000 > said / 7 + 2.5;
          const bad = foreign(r.said) || stutter(input, r.said) || slow;
          const score = likeness(input, r.said) - (tooLong ? 0.5 : 0) - (bad ? 0.4 : 0);
          if (!best || score > best.score) best = { ...r, score, said, tooLong };
          if ((!r.said && !r.looped) || score >= 0.6) break;
          console.log("Voix : lecture à refaire", { essai: i + 1, score: score.toFixed(2), autreLangue: foreign(r.said), begaie: stutter(input, r.said) }, r.said.slice(0, 80));
        }
        // Toujours trop long : on garde le début, qui correspond au texte, et on coupe les répétitions.
        if (best.tooLong && n > 0) {
          const keep = best.said > n ? n / best.said : Math.min(1, ((n / 10 + 1) * 24000) / Math.max(1, best.pcm.length));
          return best.pcm.slice(0, Math.round(best.pcm.length * Math.min(1, keep * 1.08)));
        }
        return best.pcm;
      };
      const pcm = await Promise.all(pieces.map(one));
      if (pcm.some((p) => p.length)) return new Response(toWav(pcm), { headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
      throw new Error("aucun son");
    } catch (e) {
      console.log("Voix temps réel indisponible", e && e.message);
      if (Date.now() >= Date.UTC(2027, 0, 6)) return json({ error: "La voix du professeur n'est pas disponible. Lis sa réponse à l'écran." }, 502);
    }
  }

  // Ancienne voix (gpt-4o-mini-tts), en secours jusqu'à son retrait le 6 janvier 2027.
  const speakOne = (input) =>
    fetch((env.OPENAI_BASE || "https://api.openai.com") + "/v1/audio/speech", {
      method: "POST",
      headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model: env.TTS_MODEL || "gpt-4o-mini-tts", voice, input, instructions: STYLE + (PACE[body.pace] ? " " + PACE[body.pace] : ""), response_format: "mp3" }),
    });
  const results = await Promise.all(pieces.map(speakOne));
  const bad = results.find((r) => !r.ok);
  if (bad) {
    console.log("Erreur voix", bad.status, await bad.text());
    return json({ error: "La voix du professeur n'est pas disponible. Lis sa réponse à l'écran." }, 502);
  }
  if (results.length === 1) return new Response(results[0].body, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
  // Les morceaux MP3 se lisent bout à bout (sans leurs en-têtes, qui indiquent la durée d'un seul morceau).
  const bufs = (await Promise.all(results.map((r) => r.arrayBuffer()))).map((b) => bareMp3(new Uint8Array(b)));
  const all = new Uint8Array(bufs.reduce((n, b) => n + b.byteLength, 0));
  let o = 0;
  for (const b of bufs) { all.set(new Uint8Array(b), o); o += b.byteLength; }
  return new Response(all, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
}
