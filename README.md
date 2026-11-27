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

## Comptes élèves et discussions enregistrées

- Connecte-toi avec ton `TEACHER_CODE`, puis ouvre **Espace professeur → Élèves** : écris le prénom de l'élève et touche **Créer son code**. Le code (6 caractères) n'est affiché qu'une fois : donne-le à l'élève.
- L'élève se connecte avec son code : ses discussions sont enregistrées, il les retrouve dans **Mes discussions**, et tu peux les lire depuis l'espace professeur.
- Les **voix** sont gardées aussi : celle de l'élève (bouton **Ma voix**) et celle du professeur IA (bouton **Écouter**, sans repayer la voix). Le professeur peut les écouter dans les discussions de chaque élève (**Voix de l'élève**). Elles sont rangées dans la même base de données (gratuite jusqu'à 5 Go).
- **Nouveau code** remplace le code d'un élève (l'ancien ne marche plus). **Désactiver** bloque son accès sans effacer ses discussions.

## Base de données

Les élèves, discussions et textes ajoutés dans l'app sont dans une base Cloudflare D1 nommée `ia-hiwar-db`, reliée sous le nom `DB` (voir `wrangler.jsonc`). Elle est créée automatiquement à la première mise en ligne. Si l'espace professeur indique « base de données pas encore reliée » : **Workers & Pages → ia-hiwar → Liaisons → Ajouter → Base de données D1**, nom de variable `DB`, base `ia-hiwar-db` (la créer dans **Stockage et bases de données → D1** si elle n'existe pas).

## Textes par photo ou fichier

- **Élève** : bouton **Ajouter un texte** → photo ou fichier (photo, PDF, Word, .txt, .md). Le texte sert de sujet à sa discussion : lecture, questions, explication des mots, traduction.
- **Professeur** : **Espace professeur → Textes** → photo ou fichier, relecture, puis **Enregistrer pour tous les élèves**. Ces textes s'ajoutent à ceux du dossier `textes` de GitHub.

### Réglages facultatifs

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `CLAUDE_MODEL` | `claude-haiku-5-5` | Mettre `claude-sonnet-5-5` pour un professeur plus fin (plus cher) |
| `TRANSCRIBE_MODEL` | `gpt-transcribe` | Modèle qui écoute l'élève (reçoit la liste des mots des textes) |
| `TTS_MODEL` | `gpt-4o-mini-tts` | Modèle qui parle |
| `READ_MODEL` | comme `CLAUDE_MODEL` | Modèle qui lit les photos et PDF |
| `TTS_VOICE` | `cedar` | Voix par défaut (l’élève choisit sa voix dans l’app, bouton « Voix ») |

Ces réglages facultatifs s'ajoutent au même endroit que les clés.
