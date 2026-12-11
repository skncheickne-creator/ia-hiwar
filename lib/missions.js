// Les 30 missions du Mutakallim (univers « Parler arabe »), en trois niveaux.
// t : titre arabe, f : titre français, task : ce que l'élève doit faire, ok : quand la mission est réussie,
// role : rôle joué par le professeur (jeu de rôle), s'il y en a un.
export const MISSIONS = [
  { n: 1, lvl: 1, t: "أُقَدِّمُ نَفْسِي", f: "Me présenter", task: "Se présenter : son nom, son âge, sa ville, son travail ou ses études.", ok: "Il a donné au moins quatre informations sur lui en phrases complètes." },
  { n: 2, lvl: 1, t: "أَحْكِي يَوْمِي", f: "Raconter ma journée", task: "Raconter sa journée, du réveil au coucher, en donnant l'heure des actions.", ok: "Il a raconté au moins cinq actions de sa journée, avec au moins deux heures." },
  { n: 3, lvl: 1, t: "أَصِفُ عَائِلَتِي", f: "Décrire ma famille", task: "Décrire sa famille : qui, combien, ce que fait chacun.", ok: "Il a présenté au moins trois membres de sa famille avec une information sur chacun." },
  { n: 4, lvl: 1, t: "أَصِفُ بَيْتِي", f: "Décrire ma maison", task: "Décrire sa maison : les pièces, ce qu'il y a dedans, sa pièce préférée.", ok: "Il a décrit au moins trois pièces et dit quelle est sa pièce préférée et pourquoi." },
  { n: 5, lvl: 1, t: "طَعَامِي ٱلْمُفَضَّلُ", f: "Mon plat préféré", task: "Présenter son plat préféré : ce que c'est, comment on le prépare, pourquoi il l'aime.", ok: "Il a nommé le plat, cité au moins trois ingrédients ou étapes, et donné une raison." },
  { n: 6, lvl: 1, t: "أَصِفُ صَدِيقًا", f: "Décrire un ami", task: "Décrire un ami : son physique, son caractère, ce qu'ils font ensemble.", ok: "Il a donné au moins deux traits physiques, deux traits de caractère et une activité commune." },
  { n: 7, lvl: 1, t: "فِي ٱلسُّوقِ", f: "Au marché", task: "Jeu de rôle : il est l'acheteur au marché. Il demande un produit, le prix, négocie et paie.", ok: "Il a demandé un produit et son prix, négocié au moins une fois et conclu l'achat.", role: "le vendeur du marché" },
  { n: 8, lvl: 1, t: "يَوْمُ ٱلْجُمُعَةِ", f: "Mon vendredi", task: "Raconter ce qu'il fait le vendredi : la prière, la famille, le reste de la journée.", ok: "Il a décrit au moins quatre choses qu'il fait le vendredi." },
  { n: 9, lvl: 1, t: "ٱلطَّقْسُ ٱلْيَوْمَ", f: "Le temps qu'il fait", task: "Décrire le temps qu'il fait aujourd'hui, ce qu'il porte et ce qu'il va faire.", ok: "Il a décrit le temps, ses vêtements et une activité adaptée." },
  { n: 10, lvl: 1, t: "هِوَايَتِي", f: "Mon loisir", task: "Présenter un loisir : ce qu'il aime faire, depuis quand, avec qui.", ok: "Il a présenté son loisir et répondu aux questions depuis quand et avec qui." },
  { n: 11, lvl: 2, t: "مَا فَعَلْتُ أَمْسِ", f: "Ce que j'ai fait hier", task: "Raconter sa journée d'hier, entièrement au passé (verbes au mādī).", ok: "Il a raconté au moins cinq actions d'hier avec des verbes au passé." },
  { n: 12, lvl: 2, t: "أَشْرَحُ فِكْرَةً بَسِيطَةً", f: "Expliquer une idée simple", task: "Expliquer une idée simple (par exemple pourquoi il faut boire de l'eau, ou dormir tôt) avec deux raisons.", ok: "Il a énoncé une idée et l'a justifiée avec au moins deux raisons (لِأَنَّ…)." },
  { n: 13, lvl: 2, t: "أَصِفُ طَرِيقِي", f: "Expliquer un chemin", task: "Jeu de rôle : guider le professeur de chez lui jusqu'à la mosquée ou au marché.", ok: "Il a donné au moins quatre indications de direction compréhensibles (يَمِينًا، يَسَارًا، أَمَامَ…).", role: "un visiteur perdu qui demande son chemin" },
  { n: 14, lvl: 2, t: "أُعِيدُ قِصَّةً", f: "Raconter une histoire étudiée", task: "Raconter avec ses propres mots une des histoires étudiées dans les textes.", ok: "Il a raconté le début, le milieu et la fin de l'histoire avec ses mots." },
  { n: 15, lvl: 2, t: "رِحْلَةٌ", f: "Un voyage", task: "Raconter un voyage : où, quand, avec qui, ce qui l'a marqué.", ok: "Il a répondu à où, quand, avec qui, et raconté un moment marquant." },
  { n: 16, lvl: 2, t: "أُخَطِّطُ لِغَدٍ", f: "Mon programme de demain", task: "Présenter son programme de demain, au futur (سَـ / سَوْفَ).", ok: "Il a annoncé au moins cinq actions au futur." },
  { n: 17, lvl: 2, t: "عِنْدَ ٱلطَّبِيبِ", f: "Chez le médecin", task: "Jeu de rôle chez le médecin : dire où il a mal, depuis quand, et comprendre le conseil.", ok: "Il a décrit son mal, dit depuis quand, et répondu aux questions du médecin.", role: "le médecin" },
  { n: 18, lvl: 2, t: "أُقَارِنُ", f: "Comparer", task: "Comparer deux choses (la ville et le village, l'été et l'hiver…) avec أَكْبَرُ مِنْ، أَجْمَلُ مِنْ…", ok: "Il a fait au moins trois comparaisons correctes avec la forme أَفْعَلُ مِنْ." },
  { n: 19, lvl: 2, t: "صَحَابِيٌّ أُحِبُّهُ", f: "Un compagnon que j'aime", task: "Présenter un compagnon du Prophète ﷺ qu'il aime : qui il est et une chose qu'il a faite.", ok: "Il a présenté le compagnon, raconté une de ses actions et dit pourquoi il l'aime." },
  { n: 20, lvl: 2, t: "رَمَضَانُ عِنْدَنَا", f: "Ramadan chez nous", task: "Décrire les habitudes de sa famille pendant le mois de Ramadan.", ok: "Il a décrit au moins quatre habitudes du Ramadan dans sa famille." },
  { n: 21, lvl: 3, t: "رَأْيِي", f: "Donner mon avis", task: "Donner son avis sur un sujet simple choisi avec le professeur, avec « أَظُنُّ أَنَّ… لِأَنَّ… ».", ok: "Il a donné un avis clair et l'a justifié avec au moins deux arguments." },
  { n: 22, lvl: 3, t: "أُقْنِعُ صَدِيقِي", f: "Convaincre un ami", task: "Jeu de rôle : convaincre un ami d'apprendre l'arabe, avec trois arguments.", ok: "Il a donné au moins trois arguments et répondu à une objection de l'ami.", role: "un ami qui hésite à apprendre l'arabe" },
  { n: 23, lvl: 3, t: "أُعَلِّمُ شَيْئًا", f: "Enseigner quelque chose", task: "Expliquer étape par étape comment faire les ablutions, comme un enseignant.", ok: "Il a expliqué les étapes principales dans l'ordre, avec des mots de liaison (أَوَّلًا، ثُمَّ، بَعْدَ ذَلِكَ)." },
  { n: 24, lvl: 3, t: "مُشْكِلَةٌ وَحَلٌّ", f: "Un problème et sa solution", task: "Décrire un problème de son quartier et proposer une solution.", ok: "Il a décrit le problème, sa cause, et proposé au moins une solution argumentée." },
  { n: 25, lvl: 3, t: "أَحْكِي ذِكْرَى", f: "Raconter un souvenir", task: "Raconter un souvenir d'enfance : quand, où, ce qu'il a ressenti.", ok: "Il a raconté le souvenir au passé et exprimé ce qu'il a ressenti." },
  { n: 26, lvl: 3, t: "حِوَارٌ عَلَى ٱلْهَاتِفِ", f: "Un appel téléphonique", task: "Jeu de rôle : appeler pour prendre un rendez-vous (chez le médecin, au garage…).", ok: "Il a salué, expliqué sa demande, fixé un jour et une heure, et conclu poliment.", role: "la personne qui répond au téléphone" },
  { n: 27, lvl: 3, t: "أَعْتَذِرُ وَأَشْكُرُ", f: "S'excuser et remercier", task: "Jouer deux petites scènes : s'excuser d'un retard, puis remercier quelqu'un pour un service.", ok: "Il a présenté une excuse avec une raison, puis remercié avec une phrase complète.", role: "un ami (en retard, puis qui rend service)" },
  { n: 28, lvl: 3, t: "دَرْسٌ مِنْ آيَةٍ", f: "La leçon d'un verset", task: "Choisir un verset connu et expliquer ce qu'il lui apprend dans sa vie.", ok: "Il a cité le verset, dit son sens général et donné une application concrète dans sa vie." },
  { n: 29, lvl: 3, t: "لَوْ كُنْتُ…", f: "Si j'étais…", task: "Imaginer : « si j'étais imam, enseignant, chef de quartier… je ferais… » (لَوْ كُنْتُ… لَـ…).", ok: "Il a imaginé une situation et dit au moins trois choses qu'il ferait." },
  { n: 30, lvl: 3, t: "أَتَكَلَّمُ دَقِيقَتَيْنِ", f: "Parler deux minutes", task: "Parler seul, sans s'arrêter, sur un sujet tiré au sort par le professeur.", ok: "Il a parlé longuement (au moins huit phrases suivies) sur le sujet donné, sans abandonner." },
];

// Consignes données au professeur pendant une mission.
export function missionPrompt(n) {
  const m = MISSIONS.find((x) => x.n === n);
  if (!m) return "";
  return `MISSION MUTAKALLIM n°${m.n} sur 30 — « ${m.t} » (${m.f}), niveau ${m.lvl}.
Ce que l'élève doit faire : ${m.task}
${m.role ? `C'est un jeu de rôle : tu joues ${m.role}. Reste dans ton rôle.` : ""}
Ton rôle de professeur :
- Si la mission vient d'être choisie, présente-la en arabe simple en deux ou trois phrases (ce qu'il doit faire${m.role ? ", et le rôle que tu joues" : ""}), puis invite-le à commencer.
- Fais parler l'élève le plus possible : tes réponses sont COURTES (une à trois phrases), avec une question pour l'aider à continuer quand il bloque.
- Corrige deux fautes au plus par message, selon les règles de correction (carnet d'erreurs).
- La mission est réussie quand : ${m.ok}
- Ne termine pas trop tôt : laisse-lui le temps de faire ce qui est demandé. Quand le critère est atteint (ou si l'élève dit qu'il a fini), NOTE la mission avec ce barème, sur 20 :
  • Mission réalisée (ٱلْمُهِمَّةُ) /5 : il a fait tout ce que la mission demande.
  • Grammaire et harakāt (ٱلنَّحْوُ) /5 : terminaisons, accords, article, prépositions.
  • Conjugaison (ٱلتَّصْرِيفُ) /5 : bonne personne, bon temps, bonnes voyelles du verbe.
  • Aisance et vocabulaire (ٱلطَّلَاقَةُ) /5 : il parle sans trop s'arrêter, en phrases complètes, avec les mots des textes.
  Sois juste et encourageant : note ce qu'il a vraiment dit pendant la mission.
  Mention : 18-20 مُمْتَازٌ، 15-17 جَيِّدٌ جِدًّا، 12-14 جَيِّدٌ، 10-11 مَقْبُولٌ ; moins de 10 : la mission est à refaire (حَاوِلْ مَرَّةً أُخْرَى).
- Dans ta réponse finale (en arabe, traduite en français comme d'habitude) : félicite-le (« أَحْسَنْتَ! أَنْجَزْتَ ٱلْمُهِمَّةَ ») ou encourage-le à recommencer si la note est sous 10, donne la note de chaque critère, la note sur 20 et la mention, une chose réussie et un conseil pour progresser.
- Puis écris tout à la fin, sur une ligne seule, les quatre notes exactement sous cette forme (ligne cachée à l'élève, elle sert au comptage) :
@@MISSION_NOTE: mission=4; grammaire=3; conjugaison=4; aisance=4`;
}

// Lit la ligne de note du professeur : { mission, grammaire, conjugaison, aisance, total } (chaque note sur 5).
export function readScore(text) {
  const m = /@@\s*MISSION_NOTE\s*:?([^\n]*)/i.exec(text);
  if (!m) return /@@\s*MISSION_REUSSIE/i.test(text) ? { total: null } : null;
  const nums = {};
  for (const k of ["mission", "grammaire", "conjugaison", "aisance"]) {
    const v = new RegExp(k + "\\s*[=:]\\s*(\\d+(?:[.,]\\d+)?)", "i").exec(m[1]);
    if (v) nums[k] = Math.max(0, Math.min(5, Math.round(parseFloat(v[1].replace(",", ".")))));
  }
  const vals = Object.values(nums);
  if (vals.length < 4) {
    const all = (m[1].match(/\d+(?:[.,]\d+)?/g) || []).map((x) => Math.max(0, Math.min(5, Math.round(parseFloat(x.replace(",", "."))))));
    if (all.length < 4) return { total: null };
    [nums.mission, nums.grammaire, nums.conjugaison, nums.aisance] = all;
  }
  return { ...nums, total: nums.mission + nums.grammaire + nums.conjugaison + nums.aisance };
}

export const mention = (t) => (t >= 18 ? "مُمْتَازٌ" : t >= 15 ? "جَيِّدٌ جِدًّا" : t >= 12 ? "جَيِّدٌ" : t >= 10 ? "مَقْبُولٌ" : "حَاوِلْ مَرَّةً أُخْرَى");


