// Lancé à chaque mise en ligne : prépare le texte du Coran et les tafsirs en petits fichiers internes
// (dossier public/data, bloqué de l'extérieur par le serveur), pour que le professeur lise
// seulement le passage utile à une question.
//
// Sources :
// - Texte du Coran (ʿuthmānī) : The Noble Qur'an Encyclopedia (quranenc.com), via le paquet npm quran-json (CC BY-SA 4.0).
// - Traduction française : Muhammad Hamidullah, via le même paquet.
// - Tafsirs : dossier coran/tafsirs (format « ## sourate:verset » ou « ## sourate:début-fin »).
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { plain } from "../lib/arabic.js";

const OUT = "public/data";
const CHUNK = 150_000; // taille visée d'un morceau (caractères)

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// --- Coran ---
const pkg = "node_modules/quran-json/dist";
if (!existsSync(join(pkg, "quran_fr.json"))) {
  console.log("quran-json absent : univers Coran sans texte du Coran.");
} else {
  const fr = JSON.parse(readFileSync(join(pkg, "quran_fr.json"), "utf8"));
  // Texte sans voyelles ni signes, pour retrouver un verset à partir de quelques mots.
  const plainLines = [];
  const chapters = [];
  mkdirSync(join(OUT, "quran"), { recursive: true });
  for (const ch of fr) {
    chapters.push({ n: ch.id, ar: ch.name, tr: ch.transliteration, fr: ch.translation || "", v: ch.total_verses, t: ch.type === "medinan" ? "médinoise" : ch.type === "meccan" ? "mecquoise" : "" });
    const lines = ch.verses.map((v) => `${v.id}|${v.text}|${(v.translation || "").replace(/\s+/g, " ")}`);
    writeFileSync(join(OUT, "quran", `${ch.id}.txt`), lines.join("\n"));
    for (const v of ch.verses) plainLines.push(`${ch.id}|${v.id}|${plain(v.text)}`);
  }
  writeFileSync(join(OUT, "quran-plain.txt"), plainLines.join("\n"));
  writeFileSync(join(OUT, "sourates.json"), JSON.stringify(chapters));
  console.log(`Coran : ${plainLines.length} versets.`);
}

// --- Tafsirs ---
const BOOKS = [
  ["muyassar", "01-tafsir-al-muyassar.md", "التفسير الميسر"],
  ["saadi", "02-tafsir-as-saadi.md", "تفسير السعدي"],
  ["mukhtasar", "03-al-mukhtasar-fi-tafsir.md", "المختصر في التفسير"],
  ["ibn-kathir", "04-tafsir-ibn-kathir.md", "تفسير ابن كثير"],
  ["qurtubi", "05-tafsir-al-qurtubi.md", "تفسير القرطبي"],
];
const books = [];
for (const [id, file, name] of BOOKS) {
  const path = join("coran/tafsirs", file);
  if (!existsSync(path)) continue;
  const text = readFileSync(path, "utf8");
  // Découpe en passages : { s, a, b, body }.
  const passages = [];
  const re = /^## (\d+):(\d+)(?:-(\d+))?[ \t]*$/gm;
  let m, last = null;
  while ((m = re.exec(text))) {
    if (last) last.body = text.slice(last.end, m.index).trim();
    last = { s: +m[1], a: +m[2], b: +(m[3] || m[2]), end: re.lastIndex };
    passages.push(last);
  }
  if (last) last.body = text.slice(last.end).trim();

  // Regroupe les passages d'une même sourate en morceaux d'environ CHUNK caractères.
  // index[s] = [[premier verset, dernier verset, n° du morceau], ...]
  const index = {};
  mkdirSync(join(OUT, "tafsir", id), { recursive: true });
  let k = 0, buf = [], size = 0, first = null, lastB = null, sur = null;
  const flush = () => {
    if (!buf.length) return;
    writeFileSync(join(OUT, "tafsir", id, `${k}.txt`), buf.join("\n"));
    (index[sur] ||= []).push([first, lastB, k]);
    k++; buf = []; size = 0; first = null;
  };
  for (const p of passages) {
    if (sur !== null && (p.s !== sur || size + p.body.length > CHUNK)) flush();
    sur = p.s;
    if (first === null) first = p.a;
    lastB = p.b;
    buf.push(`## ${p.a}-${p.b}\n${p.body}`);
    size += p.body.length;
  }
  flush();
  writeFileSync(join(OUT, "tafsir", id, "index.json"), JSON.stringify(index));
  books.push({ id, name });
  console.log(`Tafsir ${id} : ${passages.length} passages, ${k} morceaux.`);
}
writeFileSync(join(OUT, "tafsirs.json"), JSON.stringify(books));

