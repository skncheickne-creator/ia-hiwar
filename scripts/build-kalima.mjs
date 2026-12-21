// Lancé à chaque mise en ligne : rassemble les textes Kalima (dossier « kalima ») dans lib/kalima.js.
// Ces textes (niveaux intermédiaire et avancé) ne sont PAS dans les connaissances permanentes du professeur :
// l'élève en choisit un, et seul ce texte est donné au professeur pour l'étudier mot par mot.
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

const root = "kalima";
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.md$/i.test(f) && !f.startsWith("_")) files.push(p); } };
if (existsSync(root)) walk(root);
files.sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));

const unq = (s) => String(s || "").trim().replace(/^"(.*)"$/, "$1");
const texts = files.map((p) => {
  const raw = readFileSync(p, "utf8").replace(/^﻿/, "").replace(/\r/g, "");
  const fm = raw.match(/^---\n([\s\S]*?)\n---\n?/);
  const meta = {};
  if (fm) for (const line of fm[1].split("\n")) { const m = line.match(/^([\w-]+):\s*(.*)$/); if (m) meta[m[1]] = unq(m[2]); }
  const body = (fm ? raw.slice(fm[0].length) : raw).trim();
  const resume = (body.match(/\*\*Résumé :\*\*\s*(.+)/) || [])[1] || "";
  // Le texte à lire (section « Texte » ou « Vers »), sans les exercices.
  const sec = body.match(/^##\s*(Texte|Vers)\s*\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/m);
  return {
    id: meta.id || p.replace(/\W+/g, "-"),
    type: /poesie/.test(meta.type || "") ? "poesie" : /manfaluti|prose/.test(meta.type || "") ? "prose" : "actualite",
    niveau: meta.niveau === "avance" ? "avance" : "intermediaire",
    titre_ar: meta.titre_ar || "",
    titre_fr: meta.titre_fr || (body.match(/^#\s+(.+)$/m) || [])[1] || "",
    auteur: meta.poete || meta.rubrique || "",
    resume: resume.trim(),
    texte: sec ? sec[2].trim() : "",
    body,
  };
});
writeFileSync("lib/kalima.js",
  "// Fichier généré automatiquement par scripts/build-kalima.mjs — ne pas modifier à la main.\n" +
  "export const KALIMA = " + JSON.stringify(texts, null, 2) + ";\n");
console.log(`${texts.length} texte(s) Kalima`);
