# Ḥiwār — parler arabe avec un professeur IA

Web app où l'élève parle en arabe au micro ; le professeur (Claude) lui répond à voix haute en s'appuyant sur les textes étudiés en vidéo.

## Comment ça marche

1. L'élève parle → `/api/transcribe` transforme sa voix en texte (OpenAI).
2. `/api/chat` envoie la conversation au professeur (Claude), avec les règles (`lib/rules.js`) et les textes (`textes/`).
3. `/api/speak` lit la réponse à voix haute (OpenAI).

Les clés API restent sur le serveur Cloudflare : elles ne sont jamais dans le code ni dans le navigateur.

## Ajouter un texte

1. Sur GitHub, ouvrez le dossier `textes`, puis **Add file > Upload files**.
2. Déposez vos fichiers `.md` (ou `.txt`), un texte par fichier. Modèle : `textes/_modele.md`.
3. Cliquez sur **Commit changes**. Cloudflare remet l'app en ligne en une à deux minutes, et le professeur connaît le nouveau texte.

Les fichiers dont le nom commence par `_` sont ignorés.

## Mise en ligne sur Cloudflare (Workers)

Le projet est un Worker Cloudflare (`wrangler.jsonc`) relié à ce dépôt : chaque modification sur GitHub le remet en ligne automatiquement.

1. **Workers & Pages** → `ia-hiwar` → **Paramètres** → **Variables et secrets** → ajoutez, en type **Secret** :
   - `ANTHROPIC_API_KEY` : votre clé Claude
   - `OPENAI_API_KEY` : votre clé OpenAI
   - `TEACHER_CODE` : ton code professeur (ouvre l'**Espace professeur**, à ne donner à personne)
   - `APP_CODE` (facultatif) : un code commun « invité » ; les discussions des invités ne sont pas enregistrées
2. **Paramètres** → **Domaines et routes** : activez l'adresse **workers.dev**.
3. L'adresse de l'app est du type `ia-hiwar.<votre-compte>.workers.dev`.

## Deux univers

- **Parler arabe** : conversation autour des textes étudiés en vidéo (dossier `textes`), avec correction des fautes.
- **Comprendre le Coran** : explication des versets à partir de cinq tafsirs (dossier `coran/tafsirs`) : at-Tafsīr al-Muyassar, Tafsīr as-Saʿdī, al-Mukhtaṣar fī at-Tafsīr, Ibn Kathīr et al-Qurṭubī. Le professeur retrouve un verset à partir de quelques mots récités, cite le texte exact et nomme le mufassir. Il ne donne pas de fatwa. Pour chaque verset, il reçoit aussi le verset d'avant et d'après, le type de sourate (mecquoise ou médinoise) et les passages des tafsirs sur la cause de révélation (أسباب النزول). Ses règles (fiabilité, analyse, pédagogie, langue, rapidité) sont dans `lib/rules.js` (`CORAN_RULES`). L'élève choisit un mode de réponse : **Express** (rapide : sens, cause de révélation, sources), **Dialogue** (questions-réponses, par défaut) ou **Approfondi** (séance d'étude complète, plus longue) ; voir `CORAN_MODES`.

Les fichiers du Coran et des tafsirs sont préparés à chaque mise en ligne (`scripts/build-coran.mjs`) dans `public/data`, et restent internes au serveur (jamais servis au public).

**Sources de l'univers Coran** : texte du Coran (ʿuthmānī) de l'Encyclopédie du Noble Coran (quranenc.com) et traduction française de M. Hamidullah, via le paquet `quran-json` (licence CC BY-SA 4.0, à créditer) ; tafsirs de la bibliothèque QUL (Tarteel), via github.com/spa5k/tafsir_api. Vérifier leurs conditions d'utilisation avant un usage commercial.

## Page d'accueil

À l'ouverture, une page affiche la citation « لَا تَنْتَظِرْ أَنْ تَتَعَلَّمَ لِتَتَكَلَّمَ، بَلْ تَكَلَّمْ لِتَتَعَلَّمَ » avec une animation, puis trois boutons : **Recevoir un code** (message WhatsApp), **J'ai déjà mon code** et **Je veux seulement visiter** (sans code, discussions non enregistrées, limite par jour : `VISIT_LIMIT`). La citation reste ensuite en haut de l'accueil.

## Missions Mutakallim et carnet d'erreurs

- **Missions** (univers « Parler arabe ») : le bouton « Réaliser 1 mission Mutakallim » ouvre les 30 missions en trois niveaux (`lib/missions.js`). Le professeur présente la mission, fait parler l'élève, et la déclare réussie quand le critère est atteint ; le compteur « x / 30 » s'affiche sur le bouton.
- **Carnet d'erreurs** : chaque faute corrigée (deux au plus par échange) est rangée avec l'heure, le professeur et l'univers. Bouton carnet en haut de chaque discussion, et dans le menu ☰ de l'accueil.

## Appel en direct (temps réel)

Dans « Parler arabe » : bouton **Appel en direct** (accueil) ou icône téléphone à côté du micro. Le professeur répond du tac au tac à la voix (modèle temps réel d'OpenAI) ; l'écran montre seulement une boule avec des ondes. Après chaque échange, le texte s'écrit dans la discussion (arabe + traduction française par Claude) et est enregistré ; carnet d'erreurs et missions fonctionnent aussi.

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `CALL_MINUTES` | illimité | Minutes d'appel par jour et par élève (ou pour toi). Vide = illimité, `30` = 30 min, `0` = pas d'appel |
| `VISIT_CALL_MINUTES` | `3` | Minutes d'appel par jour en mode visite (`0` : pas d'appel en visite) |
| `REALTIME_MODEL` | `gpt-realtime-2.1-mini` | Modèle de l'appel |

## Vérifier avant d'envoyer

Après un enregistrement, la phrase transcrite s'affiche : l'élève peut la réécouter, la corriger, recommencer ou annuler avant de l'envoyer. Réglage dans **Voix → Avant d'envoyer ma voix** (« Envoi direct » pour envoyer sans vérifier). Pour une photo de texte, le bouton **Refaire** reprend la photo ; le texte n'est envoyé qu'avec la question suivante.

## Comptes élèves et discussions enregistrées

- Connecte-toi avec ton `TEACHER_CODE`, puis ouvre **Espace professeur → Élèves** : écris le prénom de l'élève et touche **Créer son code**. Le code (6 caractères) n'est affiché qu'une fois : donne-le à l'élève.
- L'élève se connecte avec son code : ses discussions sont enregistrées, il les retrouve dans **Mes discussions**, et tu peux les lire depuis l'espace professeur.
- Les **voix** sont gardées aussi : celle de l'élève (bouton **Ma voix**) et celle du professeur IA (bouton **Écouter**, sans repayer la voix). Le professeur peut les écouter dans les discussions de chaque élève (**Voix de l'élève**). Elles sont rangées dans la même base de données (gratuite jusqu'à 5 Go).
- **Durée de l'accès** : à la création, choisis 1 mois, 3 mois, 6 mois, 1 an ou illimité. À la fin, le code ne marche plus (l'élève voit comment renouveler) ; **+ 6 mois** / **+ 1 an** prolongent l'accès sans changer le code.
- **Nouveau code** remplace le code d'un élève (l'ancien ne marche plus). **Désactiver** bloque son accès sans effacer ses discussions.

## Base de données

Les élèves, discussions et textes ajoutés dans l'app sont dans une base Cloudflare D1 nommée `ia-hiwar-db`, reliée sous le nom `DB` (voir `wrangler.jsonc`). Elle est créée automatiquement à la première mise en ligne. Si l'espace professeur indique « base de données pas encore reliée » : **Workers & Pages → ia-hiwar → Liaisons → Ajouter → Base de données D1**, nom de variable `DB`, base `ia-hiwar-db` (la créer dans **Stockage et bases de données → D1** si elle n'existe pas).

## Textes par photo ou fichier

- **Élève** : bouton **Ajouter un texte** → photo ou fichier (photo, PDF, Word, .txt, .md). Le texte sert de sujet à sa discussion : lecture, questions, explication des mots, traduction. La photo (en petit) ou le fichier apparaît dans la discussion, avec le texte lu ; le bouton image en haut de la discussion ouvre tous les médias envoyés. Ils sont gardés avec la discussion (table `media`).
- **Professeur** : **Espace professeur → Textes** → photo ou fichier, relecture, puis **Enregistrer pour tous les élèves**. Ces textes s'ajoutent à ceux du dossier `textes` de GitHub.

### Réglages facultatifs

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `VISIT_LIMIT` | `90` | Bouton « Je veux seulement visiter » (sans code, rien n'est enregistré) : nombre d'appels payants par appareil et par jour (environ 3 par échange). `0` ferme la visite. |
| `CLAUDE_MODEL` | `claude-haiku-5-5` | Mettre `claude-sonnet-5-5` pour un professeur plus fin (plus cher) |
| `TRANSCRIBE_MODEL` | `gpt-transcribe` | Modèle qui écoute l'élève (reçoit la liste des mots des textes) |
| `TTS_MODEL` | `gpt-4o-mini-tts` | Modèle qui parle |
| `READ_MODEL` | comme `CLAUDE_MODEL` | Modèle qui lit les photos et PDF |
| `TTS_VOICE` | `cedar` | Voix par défaut (l’élève choisit son professeur dans l’app : Youssef, Maryam, Bilal, Omar, Ibrahim, Khadija, Aïcha ou Fatima, chacun avec sa voix et son visage dessiné) |

Ces réglages facultatifs s'ajoutent au même endroit que les clés.

## Boîte à outils du Sarf

Quand un professeur corrige une faute de **conjugaison**, il la range dans le carnet d'erreurs avec le verbe et le temps (5e champ `CONJ verbe / temps` de la ligne cachée `@@ERREUR`).
Dans le carnet, l'élève ouvre « Voir la conjugaison » : le tableau complet du verbe à ce temps, la bonne forme surlignée. Un filtre « Conjugaison » ne montre que ces fautes.
Sous la réponse du professeur, un bouton mène directement au carnet, sur les fautes de cet échange.
Le tableau est préparé une seule fois par verbe et par temps (`POST /api/conj`, modèle `CONJ_MODEL`, par défaut claude-sonnet-5-5), puis gardé pour tous les élèves.

### Appel en direct et réseau faible

- Coupure courte du réseau : la ligne est gardée 8 s, puis rouverte automatiquement (3 essais). Le professeur reprend là où vous en étiez, le minuteur continue.
- Réseau faible (paquets perdus, délai) : un bandeau le signale et propose de passer aux messages vocaux.
- Réduction du bruit de la rue (`REALTIME_NOISE`, par défaut near_field ; far_field si le téléphone est loin de la bouche) et un professeur qui attend un peu plus avant de répondre (`REALTIME_EAGERNESS`, par défaut low).
- Sous-titres pendant l'appel : l'arabe du professeur au fil de sa voix, sa traduction dès qu'elle est prête, et ce que l'appli a entendu de l'élève (« Toi : »).
- Les échanges sont rangés dans l'ordre exact donné par OpenAI (éléments de la conversation), puis enregistrés. Traduction fidèle phrase par phrase avec le contexte des échanges précédents (`CALL_TEXT_MODEL`, par défaut claude-sonnet-5-5, Haiku en secours).

## Voix des professeurs (lecture à voix haute)

Depuis décembre 2026, la voix utilise le modèle temps réel d'OpenAI (`VOICE_MODEL`, par défaut gpt-realtime-2.1-mini) par WebSocket, car gpt-4o-mini-tts est retiré le 6 janvier 2027.
- Le texte arabe est lu tel quel ; si la voix « répond » au lieu de lire (vérifié avec sa transcription), elle recommence une fois.
- Le son est rendu en WAV 16 kHz. Omar (onyx) prend la voix « echo ».
- En secours, l'ancienne voix (gpt-4o-mini-tts) est utilisée jusqu'au 6 janvier 2027. `VOICE_ENGINE=speech` force l'ancienne voix.

## Niveaux et textes

L'élève choisit son niveau en haut de l'accueil, avant le mode ; le niveau vaut pour toute l'appli (« Parler arabe » et « Comprendre le Coran », discussion et appel). Changer de niveau affiche une page de chargement et repart d'une nouvelle discussion. Niveau par défaut : débutant.
- **Débutant** : les 10 histoires (`textes/`) ;
- **Intermédiaire** : 12 textes d'al-Manfalūṭī, an-Naẓarāt (`kalima/manfaluti/`) ;
- **Avancé** : 10 poèmes antéislamiques (`kalima/poemes/`).

Le professeur reçoit les textes complets du niveau choisi et seulement les titres des autres niveaux (`knowledge(env, level)` dans `functions/api/chat.js`), avec une consigne de difficulté adaptée. Pour le Coran, `CORAN_LEVELS` adapte la profondeur des explications. Le niveau est aussi transmis à l'appel en direct.
Fichiers Kalima : un Markdown par texte, avec un en-tête (`id`, `type`, `niveau`, `titre_ar`, `titre_fr`, `poete` ou `rubrique`), une section `## Texte` ou `## Vers`, rassemblés par `scripts/build-kalima.mjs` dans `lib/kalima.js`. Le professeur est un soutien au cours : l'étude mot par mot reste réservée à la classe.

### Sous-titres pendant l'enregistrement

Pendant qu'un élève enregistre un message vocal, ce qu'il dit s'écrit en direct dans la barre (session de transcription OpenAI en WebRTC, `POST /api/realtime/listen`, modèle `LIVE_TRANSCRIBE_MODEL`, par défaut gpt-live-transcribe, puis gpt-4o-transcribe en secours). Le texte envoyé au professeur reste celui de `/api/transcribe`. `LIVE_CAPTIONS=off` désactive les sous-titres.
