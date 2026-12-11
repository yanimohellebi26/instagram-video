# SubSense — analyse de vidéos Instagram

[![CI](https://github.com/yanimohellebi26/instagram-video/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/instagram-video/actions/workflows/ci.yml)

Collez le lien d'un reel Instagram : SubSense télécharge la vidéo, en extrait la piste audio, la transcrit, puis demande à un modèle de langage de décrire le propos : résumé, thèmes, ton, style de communication, traits qui se dégagent du discours et public visé. L'interface affiche chaque étape au fur et à mesure.

Projet d'étude full-stack : un pipeline média (yt-dlp → FFmpeg → reconnaissance vocale → LLM) derrière une API FastAPI en streaming, avec une interface React. Lisez la section [Conformité](#conformité-et-usage-responsable) avant de l'utiliser sur une vraie vidéo.

![Interface de SubSense : champ du lien Instagram, choix de la langue parlée et bouton Analyser](docs/capture-interface.png)

*Capture de l'interface au démarrage (build de production, Chrome headless). Pendant une analyse, la liste des étapes s'affiche sous le formulaire, puis la transcription et les cartes d'analyse.*

## Fonctionnement

| Étape | Module | Ce qui se passe |
|---|---|---|
| 1. Téléchargement | `backend/telechargement_video.py` | L'URL doit désigner une publication Instagram (reel, post ou IGTV) ; tout autre lien est refusé avant d'appeler yt-dlp. La vidéo (200 Mo au plus) est écrite dans un dossier temporaire propre à la requête. |
| 2. Audio | `backend/transcription_audio.py` | FFmpeg extrait la piste audio en AAC mono 16 kHz : assez pour la reconnaissance vocale, et sous la limite de 25 Mo de l'API jusqu'à une cinquantaine de minutes. |
| 3. Transcription | `backend/transcription_audio.py` | API de transcription d'OpenAI (`whisper-1` par défaut), avec la langue choisie dans l'interface ou détection automatique. |
| 4. Analyse | `backend/analyse_contenu.py` | Modèle de chat d'OpenAI (`gpt-4o-mini` par défaut) en mode JSON ; la réponse est validée et ramenée à six champs fixes. |

Sans clé OpenAI, les étapes 1 et 2 s'exécutent et les étapes 3 et 4 sont signalées comme ignorées. Le dossier temporaire est supprimé à la fin du traitement, qu'il réussisse ou non.

### Architecture

```mermaid
flowchart LR
    UI["Interface<br/>React + Vite"] -- "POST /analyser<br/>{url, langue}" --> API["API FastAPI<br/>main.py"]
    API -- "flux NDJSON<br/>une ligne par étape" --> UI
    API --> T["1. Téléchargement<br/>yt-dlp"]
    T --> A["2. Audio<br/>FFmpeg, AAC mono 16 kHz"]
    A --> W["3. Transcription<br/>API OpenAI, whisper-1"]
    W --> L["4. Analyse<br/>LLM OpenAI, mode JSON"]
    T -.-> D[("Dossier temporaire<br/>supprimé à la fin")]
    A -.-> D
```

```
frontend/  (React 19 + Vite)
  src/App.jsx          formulaire, progression des étapes, transcription, cartes d'analyse
  src/pipeline.js      appel de l'API et lecture du flux NDJSON (testé avec Vitest)
        │
        │  POST /analyser {url, langue}  →  une ligne JSON par changement d'étape
        ▼
backend/   (FastAPI)
  main.py                   API : /analyser (flux NDJSON), /sante, /docs
  telechargement_video.py   validation de l'URL + yt-dlp
  transcription_audio.py    FFmpeg + API de transcription
  analyse_contenu.py        prompt, appel du LLM, validation du JSON
  tests/                    46 tests pytest
```

L'API répond en NDJSON (`application/x-ndjson`) plutôt qu'en un seul JSON final : l'interface lit le flux avec `fetch` et met à jour l'étape concernée à chaque ligne. Une analyse complète produit huit lignes de cette forme :

```
{"etape": "telechargement", "statut": "en_cours"}
{"etape": "telechargement", "statut": "termine", "taille_octets": …}
{"etape": "audio", "statut": "en_cours"}
{"etape": "audio", "statut": "termine", "taille_octets": …}
{"etape": "transcription", "statut": "en_cours", "modele": "whisper-1"}
{"etape": "transcription", "statut": "termine", "texte": "…"}
{"etape": "analyse", "statut": "en_cours", "modele": "gpt-4o-mini"}
{"etape": "analyse", "statut": "termine", "resultat": {"resume": "…", "themes": ["…"], "ton": "…", "style_communication": "…", "traits_percus": ["…"], "public_cible": "…"}}
```

Une étape peut aussi finir en `"ignoree"` (pas de clé) ou en `"erreur"` avec un `"message"` ; le flux s'arrête alors. Une requête invalide (URL hors Instagram, code de langue inconnu) est refusée en amont avec une erreur HTTP 422.

## Installation

Prérequis : Python 3.10 ou plus, Node.js 20 ou plus, [FFmpeg](https://ffmpeg.org/download.html) et, pour la transcription et l'analyse, une clé d'API OpenAI.

```bash
git clone https://github.com/yanimohellebi26/instagram-video.git
cd instagram-video
cp .env.example .env              # puis renseigner OPENAI_API_KEY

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

`GET /sante` indique si FFmpeg est trouvé et si une clé OpenAI est configurée.

### Configuration

Toutes les variables se règlent dans le `.env` à la racine (voir [`.env.example`](.env.example)) :

| Variable | Défaut | Rôle |
|---|---|---|
| `OPENAI_API_KEY` | vide | Active la transcription et l'analyse. |
| `OPENAI_TRANSCRIPTION_MODEL` | `whisper-1` | Modèle de transcription. |
| `OPENAI_ANALYSIS_MODEL` | `gpt-4o-mini` | Modèle de chat (doit accepter le mode JSON). |
| `FFMPEG_BIN` | `ffmpeg` | Chemin de FFmpeg s'il n'est pas dans le `PATH`. |
| `CORS_ORIGINS` | `http://localhost:5173` | Origines autorisées à appeler l'API. |
| `VITE_API_URL` | `http://localhost:8000` | Adresse de l'API vue par l'interface. |

## Utilisation

Dans l'interface : collez le lien d'une publication (`https://www.instagram.com/reel/…`), choisissez la langue parlée ou laissez la détection automatique, puis cliquez sur **Analyser**.

Sans interface :

```bash
curl -N -X POST http://localhost:8000/analyser \
  -H 'Content-Type: application/json' \
  -d '{"url": "https://www.instagram.com/reel/<identifiant>/", "langue": "fr"}'
```

## Tests et qualité

```bash
# dans backend/
pip install -r requirements-dev.txt
pytest -q && ruff check . && ruff format --check .

# dans frontend/
npm test && npm run lint && npm run build
```

- **Backend, 46 tests pytest.** Validation des URL (formats acceptés, domaines voisins, schémas refusés) ; extraction audio avec le vrai FFmpeg sur une vidéo synthétique générée pendant les tests (format de sortie vérifié : AAC, mono, 16 kHz) ; transcription et analyse avec un faux client OpenAI ; flux complet de `POST /analyser` dans quatre cas : sans clé, avec clé, échec du téléchargement, erreur de l'API OpenAI. Aucun test n'accède à Instagram ni à OpenAI. Si FFmpeg n'est pas installé, `imageio-ffmpeg` (dépendance de développement) en fournit un.
- **Interface, 8 tests Vitest** sur la lecture du flux NDJSON (lignes coupées entre deux paquets réseau), la mise à jour des étapes et les messages d'erreur.
- **CI GitHub Actions** : ruff et pytest sous Python 3.10 et 3.13, puis ESLint, Vitest et build de production.

## État du projet et limites

Ce qui est vérifié : les tests ci-dessus passent ; le backend et l'interface se lancent ; l'API valide les entrées et enchaîne les étapes comme décrit.

Ce qui ne l'est pas : aucune analyse de bout en bout sur une vraie vidéo Instagram avec une vraie clé OpenAI n'a été faite dans le cadre de cette mise à niveau, et la qualité des transcriptions et des analyses n'a pas été mesurée. Le dépôt ne donne donc aucun chiffre de précision.

Limites connues :

- Instagram demande souvent une connexion pour servir ses vidéos ; yt-dlp échoue alors (`login required`) et l'outil ne gère volontairement ni cookies ni identifiants.
- Les extracteurs de yt-dlp suivent les changements d'Instagram : mettez-le à jour (`pip install -U yt-dlp`) si le téléchargement échoue.
- Les « traits perçus » décrivent l'impression laissée par un discours de quelques dizaines de secondes, pas la personnalité réelle de la personne.
- Une requête bloque un worker pendant tout le traitement ; rien n'est prévu pour un usage à plusieurs utilisateurs (file d'attente, quotas).

## Conformité et usage responsable

Ce dépôt est un projet d'étude. Avant de l'utiliser sur une vidéo, lisez ceci :

- **Conditions d'utilisation d'Instagram.** Les [conditions d'utilisation d'Instagram](https://help.instagram.com/581066165581870) interdisent de collecter des informations de façon automatisée sans l'autorisation expresse de Meta. Télécharger une vidéo avec `yt-dlp` peut donc les enfreindre, même si la vidéo est publique. Le projet ne fournit aucune autorisation de ce type : c'est à vous de vérifier que votre usage est permis.
- **Droit d'auteur.** Une vidéo appartient à son auteur. N'analysez que des vidéos dont vous êtes l'auteur ou pour lesquelles vous avez l'accord de l'ayant droit, et ne redistribuez ni la vidéo, ni l'audio, ni la transcription.
- **Données personnelles (RGPD).** La voix, l'image et les propos d'une personne identifiable sont des données personnelles ; en déduire des traits de personnalité est un profilage. Ne le faites pas sans base légale (par exemple le consentement de la personne filmée). L'audio et la transcription sont envoyés à OpenAI, qui les traite selon ses propres conditions.
- **Comptes privés.** L'outil ne contourne aucune restriction d'accès : il ne gère ni connexion ni cookies, et ne doit pas servir à récupérer un contenu privé.
- **Aucune conservation.** Le backend travaille dans un dossier temporaire supprimé à la fin de chaque analyse ; il ne garde ni vidéo, ni audio, ni transcription. Le `.gitignore` exclut aussi les fichiers `.mp4`, `.m4a`, `.wav` et `.webm`.

Ce texte n'est pas un avis juridique.

## Technologies

Python · FastAPI · yt-dlp · FFmpeg · API OpenAI (Whisper, GPT) · React 19 · Vite · pytest · Vitest · GitHub Actions

## Licence

Code sous licence [MIT](LICENSE). La licence couvre le code de ce dépôt, pas les vidéos analysées ni leurs transcriptions : voir [Conformité](#conformité-et-usage-responsable).
