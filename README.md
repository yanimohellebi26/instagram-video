# SubSense — analyse de vidéos Instagram

[![CI](https://github.com/yanimohellebi26/instagram-video/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/instagram-video/actions/workflows/ci.yml)

> **In English.** SubSense transcribes a short video and places the words on the sound wave, like the rythmo band used in dubbing studios. It then notes the themes, the tone and the intended audience next to the sentences they come from. The audio is extracted in the browser, so the video never leaves the device, and a speech detector stops the model from inventing words over music. On 682 read sentences from FLEURS, the online version gets about 4 words in 100 wrong in French and in English (word error rate 3.9% and 3.8%); noisy videos will be harder. Word positions inside a sentence are estimated. [Try a recorded clip](https://subsense-six.vercel.app).

**Démo : [subsense-six.vercel.app](https://subsense-six.vercel.app)** — déposez une vidéo ou un son, ou parlez au micro (2 minutes au plus). Trois extraits libres de droits, enregistrés d'avance, se consultent sans appel au modèle, y compris quand l'analyse en direct est coupée.

SubSense transcrit une courte vidéo, cale le texte sur le son et demande à un modèle de langage de décrire le propos : résumé, thèmes, ton, style et public visé. Le résultat se lit sur une bande rythmo, le ruban des studios de doublage : la forme d'onde et les mots défilent sous une barre fixe, et l'analyse est notée en marge des phrases. Dessous, chaque phrase garde le morceau de son dont elle vient, son débit et ses notes.

Projet d'étude full-stack, en deux versions qui partagent la même interface React : une version en ligne (Gemini derrière une fonction Vercel) et une version à installer (FastAPI, yt-dlp, FFmpeg, faster-whisper ou OpenAI). Lisez la section [Conformité](#conformité-et-usage-responsable) avant de l'utiliser sur une vraie vidéo.

![Interface de SubSense : la bande rythmo avec la forme d'onde, les mots écrits à la main et la barre rouge, puis la feuille de résultat](docs/capture-interface.png)

## Deux versions

| | En ligne | À installer |
|---|---|---|
| Entrée | Fichier ou micro, 2 minutes au plus | Fichier (200 Mo au plus), micro ou lien Instagram |
| Préparation du son | Dans le navigateur ; la vidéo n'est pas envoyée | FFmpeg |
| Filtre de parole | Silero, en WebAssembly | Silero, par faster-whisper |
| Transcription | Gemini | faster-whisper sur processeur, ou API d'OpenAI |
| Analyse | Gemini, chaque note ancrée à une phrase | OpenAI ou Gemini, sans ancrage |
| Traits perçus | Non : une vraie voix est celle d'une personne identifiable | Oui |
| Envoi à un tiers | Le son et le texte, à Google | Le texte seulement, avec le moteur local |

## La version en ligne

1. **Dans le navigateur** (`frontend/src/son.js`), `decodeAudioData` lit la piste audio et la convertit en WAV mono 16 kHz : 3,8 Mo pour 2 minutes, sous la limite de 4,5 Mo d'une requête Vercel. Une voix enregistrée trop bas est remontée ; un son muet n'est pas envoyé.
2. **La fonction** (`frontend/api/analyser.js`) contrôle le format, la durée et les quotas, puis cherche de la parole avec le détecteur Silero. Sans parole, elle s'arrête là, sans appeler le modèle.
3. **Transcription** par Gemini, en phrases datées, avec un schéma JSON imposé.
4. **Calage** (`frontend/src/calage.js`). Les horodatages du modèle s'écartent parfois d'une seconde. Un alignement par programmation dynamique cherche les pauses du son qui donnent à chaque groupe de mots une durée en rapport avec sa longueur ; l'horodatage du modèle n'est qu'un indice. À l'intérieur d'un groupe, la place des mots reste une estimation.
5. **Analyse** par un second appel, qui donne pour chaque note le numéro de la phrase concernée. Le débit et la plus longue pause sont calculés sur le son.

Pourquoi un détecteur avant Gemini : interrogé sur l'extrait musical du dépôt, sans aucune parole, Gemini a rendu une phrase entière, et sur une série de bips il a compté « un deux trois quatre cinq six sept ». Lui demander d'abord s'il entendait quelqu'un n'a pas suffi.

**Limites de la démo.** 6 analyses par heure et par adresse IP, 150 par jour, 45 secondes de délai. Une demande restée 10 secondes sans réponse est relancée une fois. Les compteurs vivent en mémoire, donc chaque instance de la fonction a les siens : c'est un frein à l'abus, pas un compte exact. La fonction ne stocke ni ne journalise le son et le texte. Sans clé, la page garde les trois extraits enregistrés.

### Taux d'erreur mesuré

Le 25 décembre 2026, toutes les phrases distinctes du corpus de test FLEURS (lues au calme) sont passées par le code de la fonction : détecteur de parole, Gemini 3.5 Flash, calage. La langue n'était pas indiquée.

| | Phrases | Taux d'erreur de mots | Intervalle à 95 % | Phrases sans aucune erreur |
|---|---|---|---|---|
| Français | 332 | 3,9 % | 3,3 à 4,5 % | 183 |
| Anglais | 350 | 3,8 % | 3,2 à 4,4 % | 194 |

Les premiers essais, sur 200 phrases par langue au plus, ont révélé deux défauts, corrigés depuis. Une voix enregistrée très bas était prise pour du silence. Et quand l'enregistrement commençait par un silence, la première phrase était souvent jetée : le français était alors à 7,8 % d'erreur. Sur les phrases jamais regardées pendant la correction (132 en français, 150 en anglais), le taux est de 3,9 % dans les deux langues. Un nombre écrit autrement (« 11th » pour « eleventh ») compte comme une erreur. Méthode, réponses brutes et limites : [`evaluation/`](evaluation/README.md).

## La version à installer

| Étape | Module | Ce qui se passe |
|---|---|---|
| 1. Import | `backend/import_fichier.py` | Vidéo ou audio local de 200 Mo au plus, refusé si l'extension n'est pas acceptée. Aucun accès à Instagram. |
| 1 bis. Téléchargement | `backend/telechargement_video.py` | L'URL doit désigner une publication Instagram (reel, post ou IGTV) ; tout autre lien est refusé avant d'appeler yt-dlp. La vidéo (200 Mo au plus) est écrite dans un dossier temporaire propre à la requête. |
| 2. Audio | `backend/transcription_audio.py` | FFmpeg extrait la piste audio en AAC mono 16 kHz : assez pour la reconnaissance vocale, et sous la limite de 25 Mo de l'API jusqu'à une cinquantaine de minutes. |
| 3. Transcription | `backend/transcription_audio.py` | Au choix : faster-whisper sur le processeur (`small` en int8 par défaut, sans clé ni envoi à un tiers) ou l'API d'OpenAI (`whisper-1`). Un filtre écarte d'abord les fichiers sans parole. |
| 4. Analyse | `backend/analyse_contenu.py` | Au choix : OpenAI (`gpt-4o-mini` par défaut) ou Gemini par Vertex AI, en mode JSON ; la réponse est validée et ramenée à six champs fixes. |

`backend/moteurs.py` choisit les moteurs d'après le `.env`. Sans aucune clé, la transcription se fait en local et seule l'analyse est signalée comme ignorée. Le dossier temporaire est supprimé à la fin du traitement, qu'il réussisse ou non.

**Filtre de parole.** Whisper invente du texte quand personne ne parle. Avant de l'appeler, SubSense exige donc au moins une seconde de parole selon le détecteur Silero, puis retire les segments que Whisper juge lui-même sans parole et peu vraisemblables, et les crédits de sous-titrage qu'il ajoute parfois en fin de texte. Avec l'API d'OpenAI, seuls le premier et le dernier contrôle s'appliquent. Les deux cas ont été rencontrés avec Whisper sur les extraits de ce dépôt : la musique sans parole donnait « You », et l'extrait en français finissait par « Sous-titres réalisés par la communauté d'Amara.org ». `FILTRE_PAROLE=0` désactive le filtre. Ses seuils ont été réglés sur 18 extraits, puis mesurés sur 600 extraits sans parole : le modèle `small` inventait du texte sur 46 % des musiques et 32 % des bruits, contre 1 % avec le filtre, et aucun des 800 extraits parlés n'a été perdu ([détail](evaluation/README.md#version-à-installer-faster-whisper)).

### Architecture

Version en ligne :

```mermaid
flowchart LR
    N["Navigateur<br/>vidéo, son ou micro"] -- "WAV mono 16 kHz" --> F["Fonction Vercel<br/>api/analyser.js"]
    F --> V{"Parole ?<br/>Silero"}
    V -- non --> S["Aucun texte,<br/>aucun appel"]
    V -- oui --> T["Gemini<br/>transcription"]
    T --> C["Calage sur<br/>les pauses"]
    C --> A["Gemini<br/>analyse ancrée"]
    F -- "flux NDJSON" --> N
```

Version à installer :

```mermaid
flowchart LR
    UI["Interface<br/>React + Vite"] -- "POST /analyser-fichier<br/>ou /analyser" --> API["API FastAPI<br/>main.py"]
    API -- "flux NDJSON<br/>une ligne par étape" --> UI
    API --> I["1. Import<br/>fichier local"]
    API --> T["1 bis. Téléchargement<br/>yt-dlp"]
    I --> A
    T --> A["2. Audio<br/>FFmpeg, AAC mono 16 kHz"]
    A --> W["3. Transcription<br/>faster-whisper ou OpenAI"]
    W --> L["4. Analyse<br/>OpenAI ou Gemini, mode JSON"]
    I -.-> D[("Dossier temporaire<br/>supprimé à la fin")]
    A -.-> D
```

```
frontend/  (React 19 + Vite)
  src/App.jsx          page : fichier, micro, lien, extraits, états
  src/Bande.jsx        bande rythmo : onde, mots, barre de synchro
  src/Texte.jsx        feuille de résultat : phrases, son, écarts, notes
  src/comparer.js      comparaison mot à mot avec un texte de référence
  src/son.js           décodage, WAV et micro dans le navigateur
  src/signal.js        enveloppe, WAV, mesures
  src/calage.js        alignement du texte sur les pauses
  src/pipeline.js      appels et lecture du flux NDJSON
  api/analyser.js      fonction Vercel de la version en ligne
  api/_*.js            transcription, Gemini, détecteur de parole, quotas
  scripts/evaluer.mjs  taux d'erreur de la version en ligne
        │
        │  POST /analyser-fichier (fichier, langue) ou /analyser {url, langue}  →  une ligne JSON par changement d'étape
        ▼
backend/   (FastAPI)
  main.py                   API : /analyser-fichier et /analyser (flux NDJSON), /sante, /docs
  moteurs.py                choix des moteurs d'après le .env
  import_fichier.py         contrôle et copie du fichier envoyé
  telechargement_video.py   validation de l'URL + yt-dlp
  transcription_audio.py    FFmpeg, filtre de parole, faster-whisper ou API OpenAI
  analyse_contenu.py        prompt, appel du LLM, validation du JSON
  tests/                    86 tests pytest
demo/                       fabrication des extraits libres, flux enregistrés de la version à installer
evaluation/                 taux d'erreur mesuré et réponses brutes
```

L'API répond en NDJSON (`application/x-ndjson`) plutôt qu'en un seul JSON final : l'interface lit le flux avec `fetch` et met à jour l'étape concernée à chaque ligne. L'analyse d'un fichier produit sept lignes de cette forme (huit pour un lien, dont le téléchargement a un début et une fin) :

```
{"etape": "import", "statut": "termine", "taille_octets": …}
{"etape": "audio", "statut": "en_cours"}
{"etape": "audio", "statut": "termine", "taille_octets": …}
{"etape": "transcription", "statut": "en_cours", "moteur": "local", "modele": "small"}
{"etape": "transcription", "statut": "termine", "texte": "…", "segments": [{"debut_s": …, "fin_s": …, "texte": "…", "mots": […]}]}
{"etape": "analyse", "statut": "en_cours", "moteur": "gemini", "modele": "google/gemini-3.5-flash"}
{"etape": "analyse", "statut": "termine", "resultat": {"resume": "…", "themes": ["…"], "ton": "…", "style_communication": "…", "traits_percus": ["…"], "public_cible": "…"}}
```

`segments` manque avec l'API d'OpenAI, appelée sans horodatage : le texte s'affiche alors sans défiler sur la bande. La fonction en ligne envoie les mêmes lignes à partir de la transcription, sans `traits_percus`, avec en plus `passages` (la phrase de chaque note) et `mesures`.

Une étape peut aussi finir en `"ignoree"` (pas de clé) ou en `"erreur"` avec un `"message"` ; le flux s'arrête alors. Une requête invalide (URL hors Instagram, code de langue inconnu) est refusée en amont avec une erreur HTTP 422 ; un fichier l'est en 415 (type) ou en 413 (taille).

## Installation

Prérequis : Python 3.10 ou plus, Node.js 20 ou plus, [FFmpeg](https://ffmpeg.org/download.html) et, pour l'analyse seulement, une clé OpenAI ou Vertex AI. Le modèle `small` (environ 500 Mo) est téléchargé à la première transcription locale.

```bash
git clone https://github.com/yanimohellebi26/instagram-video.git
cd instagram-video
cp .env.example .env              # puis renseigner une clé, si vous en avez une

# Backend
cd backend
python -m venv .venv
source .venv/bin/activate         # Windows : .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload         # http://localhost:8000 (documentation : /docs)

# Interface, dans un second terminal ouvert à la racine du dépôt
cd frontend
npm install
npm run dev                       # http://localhost:5173
```

Pour essayer la version en ligne sur votre machine, avec une clé Vertex AI dans le `.env` : `npm run dev:demo` sert la page et la fonction ensemble, sans backend Python.

`GET /sante` indique si FFmpeg est trouvé et quels moteurs seront utilisés.

### Configuration

Toutes les variables se règlent dans le `.env` à la racine (voir [`.env.example`](.env.example)) :

| Variable | Défaut | Rôle |
|---|---|---|
| `MOTEUR_TRANSCRIPTION` | `auto` | `local`, `openai`, ou `auto` : OpenAI si sa clé est présente, sinon local. |
| `WHISPER_LOCAL_MODEL` | `small` | Modèle faster-whisper (`tiny`, `base`, `small`…). |
| `FILTRE_PAROLE` | `1` | `0` pour transcrire même sans parole détectée. |
| `MOTEUR_ANALYSE` | `auto` | `openai`, `gemini`, ou `auto` : la première clé présente. |
| `OPENAI_API_KEY` | vide | Active OpenAI. |
| `OPENAI_TRANSCRIPTION_MODEL` | `whisper-1` | Modèle de transcription. |
| `OPENAI_ANALYSIS_MODEL` | `gpt-4o-mini` | Modèle de chat (doit accepter le mode JSON). |
| `VERTEX_API_KEY`, `VERTEX_PROJECT` | vide | Activent Gemini par Vertex AI. |
| `VERTEX_LOCATION` | `global` | Région Vertex AI. |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Modèle Gemini. |
| `FFMPEG_BIN` | `ffmpeg` | Chemin de FFmpeg s'il n'est pas dans le `PATH`. |
| `CORS_ORIGINS` | `http://localhost:5173` | Origines autorisées à appeler l'API. |
| `VITE_API_URL` | `http://localhost:8000` | Adresse de l'API vue par l'interface. |

## Utilisation

Choisissez un fichier, déposez-le sur la page ou parlez au micro ; l'analyse part aussitôt. Dans la version à installer, vous pouvez aussi coller le lien d'une publication (`https://www.instagram.com/reel/…`). Ensuite, faites glisser la bande, ou cliquez sur une phrase pour l'écouter. La bande se pilote aussi au clavier (flèches, Début, Fin), et elle avance phrase par phrase si le système demande de réduire les animations.

Sans interface :

```bash
curl -N -X POST http://localhost:8000/analyser \
  -H 'Content-Type: application/json' \
  -d '{"url": "https://www.instagram.com/reel/<identifiant>/", "langue": "fr"}'

curl -N -X POST http://localhost:8000/analyser-fichier \
  -F fichier=@frontend/public/demo/phare.mp3 -F langue=fr
```

## Extraits enregistrés

La page s'ouvre sur un extrait dont le résultat a été enregistré le 23 décembre 2026 avec la fonction en ligne (Gemini 3.5 Flash) : le consulter n'appelle aucun modèle. Les erreurs de transcription sont laissées et signalées.

| Extrait | Texte ou musique | Voix |
|---|---|---|
| `phare` | Fiction écrite pour ce dépôt, personnage inventé (MIT) | Synthèse [Piper](https://github.com/OHF-Voice/piper1-gpl) `fr_FR-siwis-medium`, corpus [SIWIS](https://datashare.is.ed.ac.uk/handle/10283/2353) (CC BY 4.0) |
| `renard` | Ésope, traduction de G. F. Townsend, 1867 (domaine public) | Synthèse Piper `en_US-ljspeech-medium`, corpus [LJ Speech](https://keithito.com/LJ-Speech-Dataset/) (domaine public) |
| `musique` | Arpèges calculés par `demo/generer_extraits.py` (MIT) | Aucune |

```bash
python demo/generer_extraits.py <dossier_des_voix> ffmpeg   # refaire les extraits (pip install piper-tts)
node frontend/scripts/enregistrer.mjs                       # refaire leurs résultats, avec une clé Vertex AI
python demo/enregistrer.py                                  # même chose avec la version à installer (demo/flux-local/)
```

Déploiement : `npx vercel deploy --prod` depuis la racine, avec `VERTEX_API_KEY`, `VERTEX_PROJECT`, `VERTEX_LOCATION` et `GEMINI_MODEL` dans les variables du projet Vercel. `.vercelignore` n'envoie que `frontend/` ; contrôlez la liste avec `--dry` avant tout envoi.

## Tests et qualité

```bash
# dans backend/
pip install -r requirements-dev.txt
pytest -q && ruff check . && ruff format --check .

# dans frontend/
npm test && npm run lint && npm run build
```

- **Backend, 86 tests pytest.** Validation des URL ; import (type refusé, fichier vide, taille maximale, nom de fichier hostile, suppression du dossier temporaire) ; choix des moteurs ; extraction audio avec le vrai FFmpeg sur une vidéo synthétique ; filtre de parole avec le vrai détecteur Silero, sur un extrait parlé et une musique ; flux complet des deux routes. Whisper et les LLM y sont simulés : aucun test n'accède à Instagram, à OpenAI ni à Vertex AI. Si FFmpeg n'est pas installé, `imageio-ffmpeg` (dépendance de développement) en fournit un.
- **Interface et fonction en ligne, 62 tests Vitest** : lecture et écriture du WAV, calage sur les pauses, comparaison mot à mot, voix trop basse, quotas (la 7e demande reçoit 429), délai et relance, pannes du modèle, clé absente ; un arpège, vérifié par le vrai détecteur Silero, ne déclenche aucun appel ; parcours de la page, du fichier déposé au message de quota. Gemini est simulé.
- **CI GitHub Actions** : ruff et pytest sous Python 3.10 et 3.13, puis ESLint, Vitest et build de production.

## État du projet et limites

**Version en ligne, 23 décembre 2026.** Un MP4, un MP3 et un enregistrement au micro simulé (la voix de l'extrait `renard`) ont été transcrits, calés et analysés dans Chrome, page et fonction servies en local. L'arpège n'a donné aucun texte. Une analyse prend d'ordinaire 5 à 7 secondes ; le modèle a parfois mis plus de 20 secondes.

**Version à installer, 22 décembre 2026.** Trois extraits dont ce dépôt a les droits ont traversé tout le pipeline, sans Instagram ni clé OpenAI : faster-whisper `small` sur processeur, puis Gemini 3.5 Flash. Les flux obtenus sont versionnés dans `demo/flux-local/` ; ils datent d'avant l'ajout des phrases datées, vérifié seulement par les tests.

| Extrait | Durée | Transcription | Analyse |
|---|---|---|---|
| `phare.mp3`, fiction en français, voix de synthèse | 24 s | Juste sauf « trois mois t'ont volé » pour « trois mouettes ont volé » et « une moite vexée » pour « une mouette vexée » | Six champs ; le résumé rétablit les mouettes d'après le contexte |
| `renard.mp3`, fable d'Ésope en anglais, voix de synthèse | 18 s | Juste, à une graphie près (*trellized*) | Six champs |
| `musique.mp3`, sans parole | 14 s | Vide, comme attendu | « Aucun propos à analyser », sans appel au LLM |

Le premier extrait, converti en vidéo MP4, est aussi passé par `POST /analyser-fichier` sur un vrai serveur.

Ce qui n'est pas vérifié : le téléchargement d'une vraie vidéo Instagram et les moteurs OpenAI (seulement simulés dans les tests). La précision de la version à installer est mesurée à part, sur FLEURS : avec le modèle `small`, 12,6 % de mots faux en français et 7,1 % en anglais au calme, 25,3 % et 9,3 % avec de la musique à 5 dB ([détail](evaluation/README.md#version-à-installer-faster-whisper)). Le [taux de la version en ligne](#taux-derreur-mesuré) ne vaut que pour des phrases lues au calme. La qualité des analyses n'a été mesurée dans aucune version.

Limites connues :

- Instagram demande souvent une connexion pour servir ses vidéos ; yt-dlp échoue alors (`login required`) et l'outil ne gère volontairement ni cookies ni identifiants.
- Les extracteurs de yt-dlp suivent les changements d'Instagram : mettez-le à jour (`pip install -U yt-dlp`) si le téléchargement échoue.
- Les « traits perçus » décrivent l'impression laissée par un discours de quelques dizaines de secondes, pas la personnalité réelle de la personne.
- Sur la bande, la place des mots est calculée à partir des pauses du son, sauf avec faster-whisper, qui date chaque mot. Avec de la musique de fond, les pauses disparaissent et le calage retombe sur les horodatages du modèle.
- Dans la version à installer, une requête bloque un worker pendant tout le traitement ; rien n'est prévu pour un usage à plusieurs utilisateurs (file d'attente, quotas).

## Conformité et usage responsable

Ce dépôt est un projet d'étude. Avant de l'utiliser sur une vidéo, lisez ceci :

- **Conditions d'utilisation d'Instagram.** Les [conditions d'utilisation d'Instagram](https://help.instagram.com/581066165581870) interdisent de collecter des informations de façon automatisée sans l'autorisation expresse de Meta. Télécharger une vidéo avec `yt-dlp` peut donc les enfreindre, même si la vidéo est publique. Le projet ne fournit aucune autorisation de ce type : c'est à vous de vérifier que votre usage est permis.
- **Droit d'auteur.** Une vidéo appartient à son auteur. N'analysez que des vidéos dont vous êtes l'auteur ou pour lesquelles vous avez l'accord de l'ayant droit, et ne redistribuez ni la vidéo, ni l'audio, ni la transcription.
- **Données personnelles (RGPD).** La voix, l'image et les propos d'une personne identifiable sont des données personnelles ; en déduire des traits de personnalité est un profilage. Ne le faites pas sans base légale (par exemple le consentement de la personne filmée). Avec le moteur `local`, l'audio reste sur votre machine ; avec `openai`, il est envoyé à OpenAI. L'analyse envoie toujours la transcription à OpenAI ou à Google, qui la traitent selon leurs propres conditions. La version en ligne envoie le son et la transcription à Google, et ne déduit aucun trait de la personne qui parle.
- **Comptes privés.** L'outil ne contourne aucune restriction d'accès : il ne gère ni connexion ni cookies, et ne doit pas servir à récupérer un contenu privé.
- **Aucune conservation.** La fonction en ligne garde le son en mémoire le temps de l'analyse, sans l'écrire ni le journaliser. Le backend travaille dans un dossier temporaire supprimé à la fin de chaque analyse ; il ne garde ni vidéo, ni audio, ni transcription. Le `.gitignore` exclut aussi les fichiers `.mp4`, `.m4a`, `.wav` et `.webm`.

Ce texte n'est pas un avis juridique.

## Technologies

Python · FastAPI · yt-dlp · FFmpeg · faster-whisper · Silero VAD · API OpenAI · Gemini (Vertex AI) · Vercel Functions · ONNX Runtime Web · React 19 · Vite · pytest · Vitest · GitHub Actions

## Licence

Code sous licence [MIT](LICENSE). Le modèle Silero VAD (`frontend/api/_silero_vad_v5.onnx`) est sous licence [MIT](https://github.com/snakers4/silero-vad/blob/master/LICENSE), les polices Playwrite FR Moderne et Schibsted Grotesk sous SIL Open Font License. La licence couvre le code de ce dépôt, pas les vidéos analysées ni leurs transcriptions : voir [Conformité](#conformité-et-usage-responsable).
