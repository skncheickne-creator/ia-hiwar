// Le cerveau : envoie la conversation à Claude avec les règles et les textes étudiés.
import { identify, json } from "../../lib/auth.js";
import { RULES, MODES, ATTACHED } from "../../lib/rules.js";
import { allTexts } from "../../lib/knowledge.js";
import { safeDb, now } from "../../lib/db.js";

const MAX_TURNS = 30;

async function knowledge(env) {
  const texts = await allTexts(env);
  if (!texts.length) return "Aucun texte n'a encore été ajouté. Converse avec des mots très fréquents du Coran.";
  return "Textes étudiés :\n\n" + texts.map((t) => `### ${t.title}\n${t.body}`).join("\n\n");
}

// Enregistre l'échange dans la discussion de l'élève (la crée si besoin). Renvoie l'identifiant de la discussion.
async function save(env, who, body, question, answer) {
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
      "INSERT INTO conversations (id, student_id, title, mode, attached_title, attached_body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(id, owner, title, body.mode || null, att ? String(att.title || "").slice(0, 120) : null, att ? att.body.slice(0, 20000) : null, t, t).run();
  } else if (att) {
    await d.prepare("UPDATE conversations SET attached_title = ?, attached_body = ? WHERE id = ?")
      .bind(String(att.title || "").slice(0, 120), att.body.slice(0, 20000), id).run();
  }
  const [u, a] = await d.batch([
    d.prepare("INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, 'user', ?, ?) RETURNING id").bind(id, question, t),
    d.prepare("INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, 'assistant', ?, ?) RETURNING id").bind(id, answer, t),
    d.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").bind(t, id),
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
  if (!messages.length || messages[messages.length - 1].role !== "user") return json({ error: "Le dernier message doit venir de l'élève." }, 400);

  const att = body.attached && typeof body.attached.body === "string" && body.attached.body.trim() ? body.attached : null;
  const attachedBlock = att ? `${ATTACHED}\n\nTitre : ${String(att.title || "Texte de l'élève").slice(0, 120)}\n${att.body.slice(0, 15000)}` : "";
  const mode = (MODES[body.mode] ? "\n\n" + MODES[body.mode] : "") +
    (body.teacher === "f" ? "\n\nTu es une professeure (femme) : quand tu parles de toi en arabe, utilise le féminin (مُعَلِّمَتُكَ، أَنَا سَعِيدَةٌ…)." : "");
  const model = env.CLAUDE_MODEL || "claude-haiku-5-5";
  // Réponse orale rapide : pas de longue réflexion avant de répondre.
  const thinking = /haiku/.test(model) ? { type: "disabled" } : /sonnet-5-5/.test(model) ? { type: "between_tools" } : undefined;

  const res = await fetch(env.ANTHROPIC_URL || "https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2000,
      output_config: { effort: "low" },
      ...(thinking ? { thinking } : {}),
      // Les règles et les textes sont mis en cache : ils coûtent beaucoup moins cher à partir du 2e message.
      system: [
        { type: "text", text: RULES + "\n\n" + (await knowledge(env)), cache_control: { type: "ephemeral" } },
        ...(attachedBlock ? [{ type: "text", text: attachedBlock }] : []),
        ...(mode ? [{ type: "text", text: mode }] : []),
      ],
      messages,
    }),
  });

  if (!res.ok) {
    const detail = await res.text();
    console.log("Erreur Claude", res.status, detail);
    if (res.status === 401) return json({ error: "La clé API Claude est refusée. Vérifiez-la dans Cloudflare." }, 502);
    if (res.status === 400 && /credit/i.test(detail)) return json({ error: "Le professeur n'a plus de crédits. Rechargez le compte Claude." }, 502);
    if (res.status === 429) return json({ error: "Trop de demandes en même temps. Réessayez dans un instant." }, 502);
    return json({ error: "Le professeur ne répond pas pour le moment. Réessayez." }, 502);
  }

  const data = await res.json();
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  if (!text) {
    console.log("Réponse vide de Claude", data.stop_reason, JSON.stringify(data.usage));
    return json({ error: "Le professeur n'a pas su répondre cette fois. Renvoie ton message." }, 502);
  }
  let saved = {};
  try {
    saved = await save(env, who, body, messages[messages.length - 1].content, text);
  } catch (err) {
    console.log("Discussion non enregistrée", err && err.message);
  }
  return json({ text, ...saved });
}
