// Base de données Cloudflare D1 (liaison « DB ») : élèves, discussions, messages, textes ajoutés depuis l'app.
// Les tables sont créées automatiquement au premier usage.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS students (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE,
     active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS conversations (
     id TEXT PRIMARY KEY, student_id TEXT NOT NULL, title TEXT, mode TEXT,
     attached_title TEXT, attached_body TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS conv_student ON conversations (student_id, updated_at)`,
  `CREATE TABLE IF NOT EXISTS messages (
     id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id TEXT NOT NULL,
     role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS msg_conv ON messages (conversation_id, id)`,
  `CREATE TABLE IF NOT EXISTS audio (
     id TEXT PRIMARY KEY, owner TEXT NOT NULL, mime TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, kind TEXT, title TEXT, name TEXT, thumb TEXT, body TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS media_conv ON media (conversation_id)`,
  `CREATE TABLE IF NOT EXISTS errors (id TEXT PRIMARY KEY, owner TEXT NOT NULL, conversation_id TEXT, universe TEXT, voice TEXT, wrong TEXT, right_form TEXT, reason TEXT, reason_fr TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS errors_owner ON errors (owner, created_at)`,
  `CREATE TABLE IF NOT EXISTS conj_cache (key TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS missions_done (id TEXT PRIMARY KEY, owner TEXT NOT NULL, mission INTEGER NOT NULL, conversation_id TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS missions_owner ON missions_done (owner)`,
  `CREATE TABLE IF NOT EXISTS call_usage (key TEXT PRIMARY KEY, seconds INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS visits (key TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS texts (
     id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL)`,
];

let ready = null;

// Renvoie la base, ou null si elle n'est pas reliée (l'app marche alors sans enregistrement).
export async function db(env) {
  if (!env.DB) return null;
  if (!ready) {
    ready = env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)))
      // Colonne ajoutée après coup : erreur normale si elle existe déjà.
      .then(() => env.DB.prepare("ALTER TABLE messages ADD COLUMN audio_id TEXT").run().catch(() => {}))
      .then(() => env.DB.prepare("ALTER TABLE conversations ADD COLUMN universe TEXT").run().catch(() => {}))
      .then(() => env.DB.prepare("ALTER TABLE missions_done ADD COLUMN score INTEGER").run().catch(() => {}))
      .then(() => env.DB.prepare("ALTER TABLE students ADD COLUMN expires_at TEXT").run().catch(() => {}))
      .then(() => env.DB.prepare("ALTER TABLE students ADD COLUMN call_unlimited INTEGER DEFAULT 0").run().catch(() => {}))
      .then(() => env.DB.prepare("ALTER TABLE missions_done ADD COLUMN detail TEXT").run().catch(() => {}))
      .then(() => env.DB.prepare("ALTER TABLE errors ADD COLUMN conj_verb TEXT").run().catch(() => {}))
      .then(() => env.DB.prepare("ALTER TABLE errors ADD COLUMN conj_tense TEXT").run().catch(() => {}))
      .catch((err) => {
        ready = null;
        throw err;
      });
  }
  await ready;
  return env.DB;
}

// Comme db(), mais ne lance jamais d'erreur.
export async function safeDb(env) {
  try {
    return await db(env);
  } catch (err) {
    console.log("Base de données indisponible", err && err.message);
    return null;
  }
}

export const now = () => new Date().toISOString();

// Code personnel : 6 caractères faciles à lire (sans 0/O, 1/I/L).
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}
export const normalizeCode = (c) => String(c || "").toUpperCase().replace(/[\s-]/g, "");

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
