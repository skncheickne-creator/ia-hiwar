// Lecture du Coran et des tafsirs, à partir des fichiers internes préparés par scripts/build-coran.mjs.
import { plain } from "./arabic.js";

// Plafonds envoyés au professeur (caractères par livre) selon le mode choisi par l'élève.
// 0 = livre non montré (ses passages sur la cause de révélation et sur le lien entre versets restent cherchés).
const CAPS = {
  express: { muyassar: 1200, mukhtasar: 1000, saadi: 1500, "ibn-kathir": 0, qurtubi: 0 },
  dialogue: { muyassar: 2000, mukhtasar: 1500, saadi: 2500, "ibn-kathir": 1500, qurtubi: 1500 },
  approfondi: { muyassar: 2500, mukhtasar: 2500, saadi: 5000, "ibn-kathir": 5000, qurtubi: 5000 },
};
const EXCERPT_CAP = { express: 450, dialogue: 600, approfondi: 900 }; // par livre
const MAX_VERSES = 12;

// Mots repères, comparés sans voyelles.
// Cause de révélation (أسباب النزول) :
const NUZUL = ["سبب نزول", "سبب النزول", "اسباب النزول", "نزول هذه", "نزلت", "انزلت", "فانزل الله"].map(plain);
// Lien avec ce qui précède (المناسبة) :
const MUNASABA = ["مناسبة", "وجه اتصال", "اتصال هذه", "اتصالها بما قبلها", "لما ذكر تعالى", "لما ذكر الله", "ولما ذكر", "ثم انتقل", "وجه ذكر"].map(plain);

// Phrases d'un passage qui contiennent un repère (avec la phrase suivante, pour le récit).
function sentencesWith(body, keys) {
  const sent = body.split(/(?<=[.؛:!؟])\s+|\n+/);
  const out = [];
  for (let i = 0; i < sent.length; i++) {
    if (keys.some((k) => plain(sent[i]).includes(k))) {
      out.push(sent[i] + (sent[i + 1] ? " " + sent[i + 1] : ""));
      i++;
    }
  }
  return out;
}
const clip = (t, n) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, "") + " …" : t);

async function asset(env, path) {
  const res = await env.ASSETS.fetch(new Request("https://assets.local/data/" + path));
  return res.ok ? res.text() : null;
}
const cache = new Map();
async function cached(env, path, parse) {
  if (cache.has(path)) return cache.get(path);
  const txt = await asset(env, path);
  const val = txt == null ? null : parse ? parse(txt) : txt;
  if (cache.size > 40) cache.clear();
  cache.set(path, val);
  return val;
}

export async function sourates(env) {
  return (await cached(env, "sourates.json", JSON.parse)) || [];
}

// Versets a..b de la sourate s : [{ a, ar, fr }].
export async function verses(env, s, a, b) {
  const txt = await cached(env, `quran/${s}.txt`);
  if (!txt) return [];
  const out = [];
  for (const line of txt.split("\n")) {
    const i = line.indexOf("|"), j = line.indexOf("|", i + 1);
    const n = +line.slice(0, i);
    if (n >= a && n <= b) out.push({ a: n, ar: line.slice(i + 1, j), fr: line.slice(j + 1) });
  }
  return out;
}

// Retrouve des versets à partir de quelques mots récités (même sans voyelles).
export async function findVerses(env, words, limit = 6) {
  const q = plain(words);
  if (q.length < 3) return [];
  const txt = await cached(env, "quran-plain.txt");
  if (!txt) return [];
  const terms = q.split(" ").filter((w) => w.length > 1);
  const exact = [], all = [];
  for (const line of txt.split("\n")) {
    const p1 = line.indexOf("|"), p2 = line.indexOf("|", p1 + 1);
    const body = line.slice(p2 + 1);
    if (body.includes(q)) exact.push(line);
    else if (terms.length > 1 && terms.every((w) => body.includes(w))) all.push(line);
    if (exact.length >= limit) break;
  }
  const hits = [...exact, ...all].slice(0, limit).map((l) => l.split("|").slice(0, 2).map(Number));
  const res = [];
  for (const [s, a] of hits) {
    const [v] = await verses(env, s, a, a);
    if (v) res.push({ s, a, ar: v.ar, fr: v.fr });
  }
  return res;
}

// Passages d'un tafsir qui couvrent les versets a..b de la sourate s.
async function tafsirPassages(env, book, s, a, b) {
  const index = await cached(env, `tafsir/${book}/index.json`, JSON.parse);
  const chunks = (index && index[s]) || [];
  const out = [];
  for (const [first, last, k] of chunks) {
    if (last < a || first > b) continue;
    const txt = await cached(env, `tafsir/${book}/${k}.txt`);
    if (!txt) continue;
    // Repères « ## début-fin » en tête de chaque passage.
    let pos = txt.indexOf("## ");
    while (pos !== -1) {
      const eol = txt.indexOf("\n", pos);
      const [x, y] = txt.slice(pos + 3, eol).split("-").map(Number);
      const next = txt.indexOf("\n## ", eol);
      if (!(y < a || x > b)) out.push({ x, y, body: txt.slice(eol + 1, next === -1 ? txt.length : next).trim() });
      if (x > b) break;
      pos = next === -1 ? -1 : next + 1;
    }
  }
  return out;
}

// Tout ce que le professeur reçoit pour expliquer des versets. depth : express, dialogue ou approfondi.
export async function explain(env, s, a, b, depth = "dialogue") {
  const caps = CAPS[depth] || CAPS.dialogue;
  const exCap = EXCERPT_CAP[depth] || EXCERPT_CAP.dialogue;
  const list = await sourates(env);
  const sur = list.find((x) => x.n === s);
  if (!sur) return `Sourate ${s} introuvable (il y a 114 sourates).`;
  a = Math.max(1, a || 1);
  b = Math.min(sur.v, Math.max(a, b || a), a + MAX_VERSES - 1);
  if (a > sur.v) return `La sourate ${sur.tr} n'a que ${sur.v} versets.`;

  const parts = [`Sourate ${s} : ${sur.ar} (${sur.tr} — ${sur.fr})${sur.t ? ", sourate " + sur.t : ""}, ${sur.v} versets. Versets demandés : ${a} à ${b}.`, "", "Texte du Coran (à citer exactement) :"];
  for (const v of await verses(env, s, a, b)) parts.push(`(${s}:${v.a}) ${v.ar}`, `   Traduction Hamidullah : ${v.fr}`);

  // Contexte (السياق) : le verset d'avant et celui d'après.
  const around = [...(a > 1 ? await verses(env, s, a - 1, a - 1) : []), ...(b < sur.v ? await verses(env, s, b + 1, b + 1) : [])];
  if (around.length) {
    parts.push("", "Contexte (verset d'avant / d'après) :");
    for (const v of around) parts.push(`(${s}:${v.a}) ${v.ar}`, `   Traduction Hamidullah : ${v.fr}`);
  }

  const nuzul = [], link = [];
  const books = (await cached(env, "tafsirs.json", JSON.parse)) || [];
  for (const { id, name } of books) {
    const ps = await tafsirPassages(env, id, s, a, b);
    if (!ps.length) continue;
    const cap = caps[id] ?? 1500;
    const full = ps.map((p) => (p.x === p.y ? `[${s}:${p.x}] ` : `[${s}:${p.x}-${p.y}] `) + p.body).join("\n");
    const body = cap ? clip(full, cap) : "";
    if (body) parts.push("", `${name}${full.length > cap ? " (extrait du début)" : ""} :`, body);
    // Cherché dans tout le passage, même la partie non montrée ci-dessus.
    const n = sentencesWith(full, NUZUL);
    if (n.length) nuzul.push({ name, found: clip(n.filter((x) => !body.includes(x)).join(" … "), exCap) });
    // Lien avec ce qui précède : seulement dans le passage du premier verset demandé.
    const first = ps.filter((p) => p.x <= a && p.y >= a).map((p) => p.body).join("\n");
    const l = sentencesWith(first, MUNASABA).filter((x) => !body.includes(x));
    if (l.length) link.push({ name, found: clip(l.join(" … "), exCap) });
  }
  const extra = nuzul.filter((n) => n.found);
  if (extra.length) {
    parts.push("", "Cause de révélation (أسباب النزول) — passages des tafsirs :");
    for (const n of extra) parts.push(`${n.name} : ${n.found}`);
  }
  if (!nuzul.length) parts.push("", "Cause de révélation (أسباب النزول) : rien trouvé dans les passages des cinq tafsirs pour ces versets.");
  else parts.push("", "Cause de révélation (أسباب النزول) : mentionnée par " + nuzul.map((n) => n.name).join("، ") + " (vérifie que le récit concerne bien ces versets).");
  if (link.length) {
    parts.push("", `Lien avec ce qui précède (المناسبة) — passages des tafsirs sur le verset ${a} :`);
    for (const n of link) parts.push(`${n.name} : ${n.found}`);
  }
  return parts.join("\n");
}
