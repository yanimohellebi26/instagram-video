# Instagram Video Analyzer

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
# Backend
pip install -r dependances.txt

# Frontend
npm install
npm run dev
```

## Technologies

`Python` · `React` · `Vite` · `Whisper` · `yt-dlp` · NLP
