# SubSense — analyse de vidéos Instagram

[![CI](https://github.com/yanimohellebi26/instagram-video/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/instagram-video/actions/workflows/ci.yml)

**Démo : [subsense-six.vercel.app](https://subsense-six.vercel.app)** — trois extraits libres de droits, résultats enregistrés, sans backend ni clé.

Donnez une vidéo ou un fichier audio, ou collez le lien d'un reel Instagram : SubSense en extrait la piste audio, la transcrit, puis demande à un modèle de langage de décrire le propos : résumé, thèmes, ton, style de communication, traits qui se dégagent du discours et public visé. L'interface affiche chaque étape au fur et à mesure.

Projet d'étude full-stack : un pipeline média (import ou yt-dlp → FFmpeg → reconnaissance vocale → LLM) derrière une API FastAPI en streaming, avec une interface React. Lisez la section [Conformité](#conformité-et-usage-responsable) avant de l'utiliser sur une vraie vidéo.

![Interface de SubSense : champ du lien Instagram, choix de la langue parlée et bouton Analyser](docs/capture-interface.png)

*Capture de l'interface au démarrage, prise avant l'ajout de l'import de fichier : le formulaire propose maintenant aussi « Fichier local ». Pendant une analyse, la liste des étapes s'affiche sous le formulaire, puis la transcription et les cartes d'analyse.*

## Fonctionnement

| Étape | Module | Ce qui se passe |
|---|---|---|
| 1. Import | `backend/import_fichier.py` | Vidéo ou audio local de 200 Mo au plus, refusé si l'extension n'est pas acceptée. Aucun accès à Instagram. |
| 1 bis. Téléchargement | `backend/telechargement_video.py` | L'URL doit désigner une publication Instagram (reel, post ou IGTV) ; tout autre lien est refusé avant d'appeler yt-dlp. La vidéo (200 Mo au plus) est écrite dans un dossier temporaire propre à la requête. |
| 2. Audio | `backend/transcription_audio.py` | FFmpeg extrait la piste audio en AAC mono 16 kHz : assez pour la reconnaissance vocale, et sous la limite de 25 Mo de l'API jusqu'à une cinquantaine de minutes. |
| 3. Transcription | `backend/transcription_audio.py` | Au choix : faster-whisper sur le processeur (`small` en int8 par défaut, sans clé ni envoi à un tiers) ou l'API d'OpenAI (`whisper-1`). Un filtre écarte d'abord les fichiers sans parole. |
| 4. Analyse | `backend/analyse_contenu.py` | Au choix : OpenAI (`gpt-4o-mini` par défaut) ou Gemini par Vertex AI, en mode JSON ; la réponse est validée et ramenée à six champs fixes. |

`backend/moteurs.py` choisit les moteurs d'après le `.env`. Sans aucune clé, la transcription se fait en local et seule l'analyse est signalée comme ignorée. Le dossier temporaire est supprimé à la fin du traitement, qu'il réussisse ou non.

**Filtre de parole.** Whisper invente du texte quand personne ne parle. Avant de l'appeler, SubSense exige donc au moins une seconde de parole selon le détecteur Silero, puis retire les segments que Whisper juge lui-même sans parole et peu vraisemblables, et les crédits de sous-titrage qu'il ajoute parfois en fin de texte. Avec l'API d'OpenAI, seuls le premier et le dernier contrôle s'appliquent. Les deux cas ont été rencontrés sur les extraits de ce dépôt : la musique sans parole donnait « You », et l'extrait en français finissait par « Sous-titres réalisés par la communauté d'Amara.org ». `FILTRE_PAROLE=0` désactive le filtre. Ses seuils ont été réglés sur 18 extraits seulement : il réduit le risque de texte inventé, sans l'exclure.

### Architecture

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
  src/App.jsx          formulaire (fichier ou lien)
  src/Resultats.jsx    étapes, transcription et cartes d'analyse
  src/Demo.jsx         page publique en relecture (src/demo.js rejoue les flux enregistrés)
  src/pipeline.js      appel de l'API et lecture du flux NDJSON (testé avec Vitest)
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
  tests/                    84 tests pytest
demo/                       fabrication des extraits libres et enregistrement de leur flux
evaluation/                 mesure du taux d'erreur et du texte inventé (script prêt)
```

L'API répond en NDJSON (`application/x-ndjson`) plutôt qu'en un seul JSON final : l'interface lit le flux avec `fetch` et met à jour l'étape concernée à chaque ligne. L'analyse d'un fichier produit sept lignes de cette forme (huit pour un lien, dont le téléchargement a un début et une fin) :

```
{"etape": "import", "statut": "termine", "taille_octets": …}
{"etape": "audio", "statut": "en_cours"}
{"etape": "audio", "statut": "termine", "taille_octets": …}
{"etape": "transcription", "statut": "en_cours", "moteur": "local", "modele": "small"}
{"etape": "transcription", "statut": "termine", "texte": "…"}
{"etape": "analyse", "statut": "en_cours", "moteur": "gemini", "modele": "google/gemini-3.5-flash"}
{"etape": "analyse", "statut": "termine", "resultat": {"resume": "…", "themes": ["…"], "ton": "…", "style_communication": "…", "traits_percus": ["…"], "public_cible": "…"}}
```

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

Dans l'interface : choisissez un fichier local, ou collez le lien d'une publication (`https://www.instagram.com/reel/…`), choisissez la langue parlée ou laissez la détection automatique, puis cliquez sur **Analyser**.

Sans interface :

```bash
curl -N -X POST http://localhost:8000/analyser \
  -H 'Content-Type: application/json' \
  -d '{"url": "https://www.instagram.com/reel/<identifiant>/", "langue": "fr"}'

curl -N -X POST http://localhost:8000/analyser-fichier \
  -F fichier=@frontend/public/demo/phare.mp3 -F langue=fr
```

## Démo en relecture

La page publique rejoue, au rythme d'origine, les flux NDJSON d'exécutions réelles : aucun modèle n'y tourne et rien n'y est envoyé. Les erreurs de transcription sont laissées et signalées.

| Extrait | Texte ou musique | Voix |
|---|---|---|
| `phare` | Fiction écrite pour ce dépôt, personnage inventé (MIT) | Synthèse [Piper](https://github.com/OHF-Voice/piper1-gpl) `fr_FR-siwis-medium`, corpus [SIWIS](https://datashare.is.ed.ac.uk/handle/10283/2353) (CC BY 4.0) |
| `renard` | Ésope, traduction de G. F. Townsend, 1867 (domaine public) | Synthèse Piper `en_US-ljspeech-medium`, corpus [LJ Speech](https://keithito.com/LJ-Speech-Dataset/) (domaine public) |
| `musique` | Arpèges calculés par `demo/generer_extraits.py` (MIT) | Aucune |

```bash
python demo/generer_extraits.py <dossier_des_voix> ffmpeg   # refaire les extraits (pip install piper-tts)
python demo/enregistrer.py                                  # refaire les flux, avec une clé d'analyse
cd frontend && npm run build:demo                           # construire la page
```

Déploiement : `npx vercel deploy --prod` depuis la racine. `.vercelignore` n'envoie que `frontend/` ; contrôlez la liste avec `--dry` avant tout envoi.

## Tests et qualité

```bash
# dans backend/
pip install -r requirements-dev.txt
pytest -q && ruff check . && ruff format --check .

# dans frontend/
npm test && npm run lint && npm run build
```

- **Backend, 84 tests pytest.** Validation des URL ; import (type refusé, fichier vide, taille maximale, nom de fichier hostile, suppression du dossier temporaire) ; choix des moteurs ; extraction audio avec le vrai FFmpeg sur une vidéo synthétique ; filtre de parole avec le vrai détecteur Silero, sur un extrait parlé et une musique ; flux complet des deux routes. Whisper et les LLM y sont simulés : aucun test n'accède à Instagram, à OpenAI ni à Vertex AI. Si FFmpeg n'est pas installé, `imageio-ffmpeg` (dépendance de développement) en fournit un.
- **Interface, 22 tests Vitest** sur la lecture du flux NDJSON (lignes coupées entre deux paquets réseau), l'envoi d'un fichier, la mise à jour des étapes, les messages d'erreur et la démo (chaque enregistrement est rejoué dans la page jusqu'à l'analyse).
- **CI GitHub Actions** : ruff et pytest sous Python 3.10 et 3.13, puis ESLint, Vitest et build de production.

## État du projet et limites

**Exécution complète du 22 décembre 2026.** Trois extraits dont ce dépôt a les droits ont traversé tout le pipeline, sans Instagram ni clé OpenAI : faster-whisper `small` sur processeur, puis Gemini 3.5 Flash. Les flux obtenus sont versionnés dans `frontend/public/demo/`.

| Extrait | Durée | Transcription | Analyse |
|---|---|---|---|
| `phare.mp3`, fiction en français, voix de synthèse | 24 s | Juste sauf « trois mois t'ont volé » pour « trois mouettes ont volé » et « une moite vexée » pour « une mouette vexée » | Six champs ; le résumé rétablit les mouettes d'après le contexte |
| `renard.mp3`, fable d'Ésope en anglais, voix de synthèse | 18 s | Juste, à une graphie près (*trellized*) | Six champs |
| `musique.mp3`, sans parole | 14 s | Vide, comme attendu | « Aucun propos à analyser », sans appel au LLM |

Le premier extrait, converti en vidéo MP4, est aussi passé par `POST /analyser-fichier` sur un vrai serveur.

Ce qui n'est pas vérifié : le téléchargement d'une vraie vidéo Instagram et les moteurs OpenAI (seulement simulés dans les tests). Ces trois extraits montrent que le pipeline marche, pas sa précision : la qualité des transcriptions et des analyses n'a pas été mesurée, et une voix de synthèse sans bruit est un cas facile. Le script de mesure est prêt dans [`evaluation/`](evaluation/README.md), mais le calcul complet reste à faire.

Limites connues :

- Instagram demande souvent une connexion pour servir ses vidéos ; yt-dlp échoue alors (`login required`) et l'outil ne gère volontairement ni cookies ni identifiants.
- Les extracteurs de yt-dlp suivent les changements d'Instagram : mettez-le à jour (`pip install -U yt-dlp`) si le téléchargement échoue.
- Les « traits perçus » décrivent l'impression laissée par un discours de quelques dizaines de secondes, pas la personnalité réelle de la personne.
- Une requête bloque un worker pendant tout le traitement ; rien n'est prévu pour un usage à plusieurs utilisateurs (file d'attente, quotas).

## Conformité et usage responsable

Ce dépôt est un projet d'étude. Avant de l'utiliser sur une vidéo, lisez ceci :

- **Conditions d'utilisation d'Instagram.** Les [conditions d'utilisation d'Instagram](https://help.instagram.com/581066165581870) interdisent de collecter des informations de façon automatisée sans l'autorisation expresse de Meta. Télécharger une vidéo avec `yt-dlp` peut donc les enfreindre, même si la vidéo est publique. Le projet ne fournit aucune autorisation de ce type : c'est à vous de vérifier que votre usage est permis.
- **Droit d'auteur.** Une vidéo appartient à son auteur. N'analysez que des vidéos dont vous êtes l'auteur ou pour lesquelles vous avez l'accord de l'ayant droit, et ne redistribuez ni la vidéo, ni l'audio, ni la transcription.
- **Données personnelles (RGPD).** La voix, l'image et les propos d'une personne identifiable sont des données personnelles ; en déduire des traits de personnalité est un profilage. Ne le faites pas sans base légale (par exemple le consentement de la personne filmée). Avec le moteur `local`, l'audio reste sur votre machine ; avec `openai`, il est envoyé à OpenAI. L'analyse envoie toujours la transcription à OpenAI ou à Google, qui la traitent selon leurs propres conditions.
- **Comptes privés.** L'outil ne contourne aucune restriction d'accès : il ne gère ni connexion ni cookies, et ne doit pas servir à récupérer un contenu privé.
- **Aucune conservation.** Le backend travaille dans un dossier temporaire supprimé à la fin de chaque analyse ; il ne garde ni vidéo, ni audio, ni transcription. Le `.gitignore` exclut aussi les fichiers `.mp4`, `.m4a`, `.wav` et `.webm`.

Ce texte n'est pas un avis juridique.

## Technologies

Python · FastAPI · yt-dlp · FFmpeg · faster-whisper · Silero VAD · API OpenAI · Gemini (Vertex AI) · React 19 · Vite · pytest · Vitest · GitHub Actions

## Licence

Code sous licence [MIT](LICENSE). La licence couvre le code de ce dépôt, pas les vidéos analysées ni leurs transcriptions : voir [Conformité](#conformité-et-usage-responsable).
