# Instagram Video Analyzer

[![CI](https://github.com/yanimohellebi26/instagram-video/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/instagram-video/actions/workflows/ci.yml)

Outil full-stack pour **télécharger, transcrire et analyser** des vidéos Instagram, avec une interface React et un backend Python.

## Fonctionnalités

- Téléchargement de vidéos Instagram (`telechargement_video.py`)
- Transcription audio automatique (`transcription_audio.py`)
- Analyse de contenu IA (`analyse_contenu.py`)
- Interface web React + Vite

## Structure

```
├── main.py                     # Backend Python (API)
├── telechargement_video.py     # Téléchargement via yt-dlp / instaloader
├── transcription_audio.py      # Transcription Whisper / speech-to-text
├── analyse_contenu.py          # Analyse sémantique du contenu
├── main.jsx / App.jsx          # Interface React
└── dependances.txt             # Dépendances Python
```

## Installation

```bash
# Backend (FFmpeg doit être installé)
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload        # http://localhost:8000

# Frontend
cd frontend
npm install
npm run dev                      # http://localhost:5173
```

## Technologies

`Python` · `React` · `Vite` · `Whisper` · `yt-dlp` · NLP

## Conformité et usage responsable

Ce dépôt est un projet d'étude. Avant de l'utiliser sur une vidéo, lisez ceci :

- **Conditions d'utilisation d'Instagram.** Les [conditions d'utilisation d'Instagram](https://help.instagram.com/581066165581870) interdisent de collecter des informations de façon automatisée sans l'autorisation expresse de Meta. Télécharger une vidéo avec `yt-dlp` peut donc les enfreindre, même si la vidéo est publique. Le projet ne fournit aucune autorisation de ce type : c'est à vous de vérifier que votre usage est permis.
- **Droit d'auteur.** Une vidéo appartient à son auteur. N'analysez que des vidéos dont vous êtes l'auteur ou pour lesquelles vous avez l'accord de l'ayant droit, et ne redistribuez ni la vidéo, ni l'audio, ni la transcription.
- **Données personnelles (RGPD).** La voix, l'image et les propos d'une personne identifiable sont des données personnelles ; en déduire des traits de personnalité est un profilage. Ne le faites pas sans base légale (par exemple le consentement de la personne filmée).
- **Comptes privés.** L'outil ne contourne aucune restriction d'accès : il ne gère ni connexion ni cookies, et ne doit pas servir à récupérer un contenu privé.
- **Aucune conservation.** Les fichiers vidéo et audio sont des fichiers de travail : supprimez-les après l'analyse.

Ce texte n'est pas un avis juridique.
