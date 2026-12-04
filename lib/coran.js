// Lecture du Coran et des tafsirs, à partir des fichiers internes préparés par scripts/build-coran.mjs.
import { plain } from "./arabic.js";

// Plafonds envoyés au professeur pour une question (caractères par livre), pour rester rapide et peu cher.
const CAPS = { muyassar: 2500, mukhtasar: 2500, saadi: 3500, "ibn-kathir": 3000, qurtubi: 3000 };
const MAX_VERSES = 12;
const NUZUL_CAP = 700; // caractères par livre pour les passages sur la cause de révélation

// Mots qui annoncent une cause de révélation (أسباب النزول), comparés sans voyelles.
const NUZUL = ["سبب نزول", "سبب النزول", "اسباب النزول", "نزول هذه", "نزلت", "انزلت", "فانزل الله"].map(plain);

// Phrases d'un passage qui parlent de la cause de révélation (avec la phrase suivante, pour le récit).
function nuzulSentences(body) {
  const sent = body.split(/(?<=[.؛:!؟])\s+|\n+/);
  const out = [];
  for (let i = 0; i < sent.length; i++) {
    if (NUZUL.some((k) => plain(sent[i]).includes(k))) {
      out.push(sent[i] + (sent[i + 1] ? " " + sent[i + 1] : ""));
      i++;
    }
  }
  return out;
}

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

// Tout ce que le professeur reçoit pour expliquer des versets.
export async function explain(env, s, a, b) {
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
  const nuzul = [];

  const books = (await cached(env, "tafsirs.json", JSON.parse)) || [];
  for (const { id, name } of books) {
    const ps = await tafsirPassages(env, id, s, a, b);
    if (!ps.length) continue;
    const cap = CAPS[id] || 2500;
    let body = ps.map((p) => (p.x === p.y ? `[${s}:${p.x}] ` : `[${s}:${p.x}-${p.y}] `) + p.body).join("\n");
    const full = body;
    const cut = body.length > cap;
    if (cut) body = body.slice(0, cap).replace(/\s+\S*$/, "") + " …";
    parts.push("", `${name}${cut ? " (extrait du début)" : ""} :`, body);
    // Cause de révélation : cherchée dans tout le passage, même la partie coupée ci-dessus.
    let found = nuzulSentences(full).filter((x) => !body.includes(x)).join(" … ");
    const inShown = nuzulSentences(body).length > 0;
    if (found.length > NUZUL_CAP) found = found.slice(0, NUZUL_CAP).replace(/\s+\S*$/, "") + " …";
    if (found || inShown) nuzul.push({ name, found });
  }
  const extra = nuzul.filter((n) => n.found);
  if (extra.length) {
    parts.push("", "Cause de révélation (أسباب النزول) — passages des tafsirs :");
    for (const n of extra) parts.push(`${n.name} : ${n.found}`);
  }
  if (!nuzul.length) parts.push("", "Cause de révélation (أسباب النزول) : rien trouvé dans les passages des cinq tafsirs pour ces versets.");
  else parts.push("", "Cause de révélation (أسباب النزول) : mentionnée par " + nuzul.map((n) => n.name).join("، ") + " (vérifie que le récit concerne bien ces versets).");
  return parts.join("\n");
}
