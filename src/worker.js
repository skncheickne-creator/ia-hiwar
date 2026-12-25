// Point d'entrée Cloudflare Workers : envoie /api/... vers le bon service, et sert la page pour le reste.
import * as chat from "../functions/api/chat.js";
import * as transcribe from "../functions/api/transcribe.js";
import * as speak from "../functions/api/speak.js";
import * as texts from "../functions/api/texts.js";
import * as read from "../functions/api/read.js";
import * as conv from "../functions/api/conversations.js";
import * as teacher from "../functions/api/teacher.js";
import * as audio from "../functions/api/audio.js";
import * as errors from "../functions/api/errors.js";
import * as conj from "../functions/api/conj.js";
import * as missions from "../functions/api/missions.js";
import * as realtime from "../functions/api/realtime.js";
import { json } from "../lib/auth.js";

// [méthode, adresse, service] — « :id » est une partie variable de l'adresse.
const ROUTES = [
  ["POST", "/api/chat", chat.onRequestPost],
  ["POST", "/api/transcribe", transcribe.onRequestPost],
  ["POST", "/api/speak", speak.onRequestPost],
  ["GET", "/api/texts", texts.onRequestGet],
  ["POST", "/api/read", read.onRequestPost],
  ["GET", "/api/conversations", conv.list],
  ["GET", "/api/conversations/:id", conv.get],
  ["DELETE", "/api/conversations/:id", conv.remove],
  ["PATCH", "/api/conversations/:id", conv.rename],
  ["POST", "/api/audio", audio.save],
  ["GET", "/api/audio/:id", audio.get],
  ["GET", "/api/errors", errors.list],
  ["POST", "/api/conj", conj.table],
  ["GET", "/api/missions", missions.list],
  ["POST", "/api/realtime/session", realtime.session],
  ["POST", "/api/realtime/listen", realtime.listen],
  ["POST", "/api/realtime/usage", realtime.usage],
  ["POST", "/api/realtime/turn", realtime.turn],
  ["POST", "/api/realtime/tool", realtime.tool],
  ["DELETE", "/api/errors/:id", errors.remove],
  ["GET", "/api/teacher/students", teacher.students],
  ["POST", "/api/teacher/students", teacher.addStudent],
  ["POST", "/api/teacher/students/:id/code", teacher.resetCode],
  ["POST", "/api/teacher/students/:id/active", teacher.setActive],
  ["POST", "/api/teacher/students/:id/extend", teacher.extend],
  ["POST", "/api/teacher/students/:id/call", teacher.setCall],
  ["GET", "/api/teacher/students/:id/conversations", teacher.studentConversations],
  ["GET", "/api/teacher/texts", teacher.texts],
  ["POST", "/api/teacher/texts", teacher.addText],
  ["DELETE", "/api/teacher/texts/:id", teacher.removeText],
].map(([method, path, handler]) => [
  method,
  new RegExp("^" + path.replace(/:id/g, "([A-Za-z0-9-]{1,64})") + "$"),
  handler,
]);

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) {
      for (const [method, re, handler] of ROUTES) {
        if (method !== request.method) continue;
        const m = pathname.match(re);
        if (!m) continue;
        try {
          return await handler({ request, env, params: { id: m[1] } });
        } catch (err) {
          console.log("Erreur serveur", err && err.stack);
          return json({ error: "Erreur du serveur. Réessayez." }, 500);
        }
      }
      return json({ error: "Adresse inconnue." }, 404);
    }
    // Fichiers internes (Coran, tafsirs) : lus seulement par le serveur, jamais servis au public.
    if (pathname.startsWith("/data/") || pathname === "/data") return new Response("Introuvable", { status: 404 });
    return env.ASSETS.fetch(request);
  },
};
