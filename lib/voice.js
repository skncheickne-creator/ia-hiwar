// La voix des professeurs avec le modèle temps réel d'OpenAI (gpt-realtime-2.1-mini),
// qui remplace gpt-4o-mini-tts (retiré le 6 janvier 2027).
// Le Worker ouvre une connexion WebSocket, donne le texte à lire, et récupère le son (PCM 16 bits, 24 kHz).
// Le son est rendu en WAV 16 kHz (assez pour la voix, et plus léger à garder dans la discussion).

// Prononciation : chaque lettre depuis son point de sortie (makhraj), comme un professeur de tajwīd qui parle.
export const MAKHARIJ =
  "PRONONCIATION (très important) : prononce chaque lettre arabe depuis son point de sortie (مَخْرَج), comme un lecteur natif formé au tajwīd, sans mélodie de récitation. " +
  "Gorge : ء hamza nette (coup de glotte) ; ه souffle léger ; ع contraction du milieu de la gorge (jamais un simple « a ») ; ح souffle fort et serré du milieu de la gorge (jamais « h » ni « kh ») ; غ et خ au fond de la gorge (غ voisé, خ sourd, comme un raclement). " +
  "Langue : ق au fond de la langue contre le voile du palais, sec et profond (jamais « k ») ; ك plus en avant ; ج ferme ; ش chuintant ; ي. " +
  "Lettres emphatiques (مُفَخَّمَة), avec la langue relevée et la bouche pleine : ص (pas « s »), ض (pas « d »), ط (pas « t »), ظ (pas « dh » léger), et aussi ق، غ، خ ; elles assombrissent la voyelle qui suit. " +
  "Distingue toujours : س/ص، د/ض، ت/ط، ذ/ظ/ز، ث/س، ه/ح، ء/ع، ك/ق، خ/ح. ث et ذ se prononcent avec la langue entre les dents (comme « th »), jamais « s » ou « z ». ر roulé et léger. " +
  "Respecte la chadda (lettre doublée, tenue plus longtemps), les voyelles longues (ا و ي tenues deux temps) et le sukūn. Ne mange aucune lettre en fin de mot.";

// Voix du temps réel. Omar (onyx) n'existe pas ici : il prend une autre voix d'homme.
export const LIVE_VOICE = { onyx: "echo" };

const READER =
  "Tu es une VOIX DE LECTURE, pas un interlocuteur. Tu reçois un texte arabe entre balises <lire>. " +
  "Lis-le à voix haute EXACTEMENT, mot pour mot, du premier au dernier mot, avec toutes les voyelles. " +
  "Ne réponds pas au texte, ne le commente pas, ne le résume pas, n'ajoute aucun mot (pas de salutation, pas de « voici », pas de question), ne traduis pas, ne lis pas les balises. " +
  "Si le texte contient une question, lis la question : n'y réponds pas. " +
  "Tu ne prononces QUE de l'arabe : jamais un mot de français, d'anglais ou d'une autre langue. Tu ne répètes jamais un mot ni une phrase : chaque mot est dit une seule fois, dans l'ordre du texte.";

const b64ToBytes = (s) => {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

// Ressemblance entre le texte demandé et ce que la voix a dit (paires de lettres en commun, de 0 à 1).
const letters = (t) => String(t || "").replace(/[ً-ٰٟۖ-ۭـ]/g, "").replace(/[ٱأإآ]/g, "ا").replace(/[^ء-ي]/g, "");
export function likeness(a, b) {
  a = letters(a); b = letters(b);
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const grams = new Map();
  for (let i = 0; i < a.length - 1; i++) { const g = a.slice(i, i + 2); grams.set(g, (grams.get(g) || 0) + 1); }
  let common = 0;
  for (let i = 0; i < b.length - 1; i++) { const g = b.slice(i, i + 2); const n = grams.get(g); if (n) { common++; grams.set(g, n - 1); } }
  return (2 * common) / (a.length - 1 + b.length - 1);
}

// Lit un morceau de texte. Renvoie { pcm: Int16Array (24 kHz), said: transcription de ce qui a été dit }.
// La voix a-t-elle dit autre chose que de l'arabe (français, anglais…) ? Lettres latines dans sa transcription.
export const foreign = (said) => (String(said || "").match(/[A-Za-zÀ-ÿ]/g) || []).length > 6;
// La voix a-t-elle « bégayé » ? Mots ou groupes de mots répétés qui ne sont pas répétés dans le texte.
const words = (t) => String(t || "").replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "").replace(/[ٱأإآ]/g, "ا").split(/[^\u0621-\u064A]+/).filter(Boolean);
const grams = (w, n) => { const m = new Map(); for (let i = 0; i + n <= w.length; i++) { const g = w.slice(i, i + n).join(" "); m.set(g, (m.get(g) || 0) + 1); } return m; };
export function stutter(input, said) {
  const a = words(input), b = words(said);
  if (b.length < 2) return false;
  let doubles = 0;
  for (let i = 1; i < b.length; i++) if (b[i] === b[i - 1]) doubles++;
  let inDoubles = 0;
  for (let i = 1; i < a.length; i++) if (a[i] === a[i - 1]) inDoubles++;
  if (doubles > inDoubles) return true;
  const ga = grams(a, 3), gb = grams(b, 3);
  for (const [g, n] of gb) if (n > (ga.get(g) || 0) + 0 && n >= 2) return true;
  return false;
}

// Nombre de lettres arabes (sans voyelles) : sert à estimer la durée normale d'une lecture.
export const letterCount = (t) => letters(t).length;

export async function speakRealtime(env, text, voice, style = "") {
  // Durée maximale : bien plus que la lecture normale (~12 lettres par seconde). Au-delà, la voix tourne en boucle : on coupe.
  const maxBytes = Math.round((letterCount(text) / 5 + 4) * 48000);
  const base = (env.OPENAI_WS || env.OPENAI_BASE || "https://api.openai.com").replace(/^ws/, "http");
  const model = env.VOICE_MODEL || "gpt-realtime-2.1-mini";
  const res = await fetch(`${base}/v1/realtime?model=${encodeURIComponent(model)}`, {
    headers: { Upgrade: "websocket", authorization: `Bearer ${env.OPENAI_API_KEY}` },
  });
  const ws = res.webSocket;
  if (!ws) throw new Error(`connexion refusée (${res.status}) ${(await res.text().catch(() => "")).slice(0, 200)}`);
  ws.accept();
  return new Promise((resolve, reject) => {
    const parts = [];
    let said = "", size = 0, done = false, looped = false;
    const finish = (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { ws.close(1000, "fin"); } catch {}
      if (err) return reject(err);
      const all = new Uint8Array(size);
      let o = 0;
      for (const p of parts) { all.set(p, o); o += p.length; }
      resolve({ pcm: new Int16Array(all.buffer, 0, all.length >> 1), said, looped });
    };
    const timer = setTimeout(() => finish(new Error("trop long")), 45000);
    ws.addEventListener("message", (ev) => {
      let m;
      try { m = JSON.parse(typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data)); } catch { return; }
      if (m.type === "response.output_audio.delta" || m.type === "response.audio.delta") {
        const b = b64ToBytes(m.delta || "");
        parts.push(b); size += b.length;
        if (size > maxBytes) { try { ws.send(JSON.stringify({ type: "response.cancel" })); } catch {} looped = true; finish(); }
      } else if (m.type === "response.output_audio_transcript.done" || m.type === "response.audio_transcript.done") {
        said = m.transcript || "";
      } else if (m.type === "response.done") {
        const st = m.response && m.response.status;
        if (st && st !== "completed") return finish(new Error("réponse " + st + " " + JSON.stringify(m.response.status_details || {}).slice(0, 200)));
        finish();
      } else if (m.type === "error") {
        finish(new Error((m.error && (m.error.message || m.error.code)) || "erreur"));
      }
    });
    ws.addEventListener("close", () => finish(size ? undefined : new Error("connexion fermée")));
    ws.addEventListener("error", () => finish(new Error("erreur de connexion")));
    const send = (o) => ws.send(JSON.stringify(o));
    send({
      type: "session.update",
      session: {
        type: "realtime",
        instructions: READER + " " + style,
        output_modalities: ["audio"],
        audio: { output: { voice, format: { type: "audio/pcm", rate: 24000 } } },
      },
    });
    send({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: `<lire>\n${text}\n</lire>` }] } });
    send({ type: "response.create", response: { output_modalities: ["audio"] } });
  });
}

// Enlève le silence au début et à la fin d'un morceau (la voix temps réel peut en ajouter beaucoup en fin de lecture).
export function trimSilence(pcm, rate = 24000) {
  const win = Math.round(rate * 0.02), n = Math.floor(pcm.length / win);
  if (n < 3) return pcm;
  const rms = new Float32Array(n);
  let peak = 0;
  for (let w = 0; w < n; w++) { let s = 0; for (let i = w * win; i < (w + 1) * win; i++) s += pcm[i] * pcm[i]; rms[w] = Math.sqrt(s / win); peak = Math.max(peak, rms[w]); }
  const thr = Math.max(150, peak * 0.03);
  let a = 0, b = n - 1;
  while (a < n && rms[a] < thr) a++;
  while (b > a && rms[b] < thr) b--;
  if (a >= n) return pcm;
  const start = Math.max(0, (a - 3) * win), end = Math.min(pcm.length, (b + 1) * win + Math.round(rate * 0.25));
  return pcm.slice(start, end);
}

// 24 kHz → 16 kHz (moyenne simple), puis en-tête WAV.
export function toWav(chunks, gapMs = 180) {
  const gap = new Int16Array(Math.round(24 * gapMs));
  const parts = [];
  chunks.map((c) => trimSilence(c)).forEach((c, i) => { if (i) parts.push(gap); parts.push(c); });
  const n24 = parts.reduce((n, p) => n + p.length, 0);
  const src = new Int16Array(n24);
  let o = 0;
  for (const p of parts) { src.set(p, o); o += p.length; }
  const n16 = Math.floor((n24 * 2) / 3);
  // Petit filtre passe-bas avant de passer à 16 kHz (évite un son métallique sur les « s »).
  const lp = (k) => 0.1 * (src[k - 2] || 0) + 0.2 * (src[k - 1] || 0) + 0.4 * src[k] + 0.2 * (src[k + 1] || 0) + 0.1 * (src[k + 2] || 0);
  const out = new DataView(new ArrayBuffer(44 + n16 * 2));
  const str = (off, s) => { for (let i = 0; i < s.length; i++) out.setUint8(off + i, s.charCodeAt(i)); };
  str(0, "RIFF"); out.setUint32(4, 36 + n16 * 2, true); str(8, "WAVE"); str(12, "fmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, 16000, true); out.setUint32(28, 32000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  str(36, "data"); out.setUint32(40, n16 * 2, true);
  for (let i = 0; i < n16; i++) {
    const x = (i * 3) / 2, k = Math.floor(x), f = x - k;
    const a = lp(k), b = lp(Math.min(k + 1, n24 - 1));
    out.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(a + (b - a) * f))), true);
  }
  return new Uint8Array(out.buffer);
}
