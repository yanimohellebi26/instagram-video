"""Extraction de la piste audio (FFmpeg) et transcription (API OpenAI)."""

import os
import subprocess
from pathlib import Path

# Limite de taille d'un fichier envoyé à l'API de transcription d'OpenAI.
TAILLE_MAX_API_OCTETS = 25 * 1024 * 1024


class ErreurAudio(RuntimeError):
    """FFmpeg n'a pas pu extraire l'audio de la vidéo."""


def binaire_ffmpeg() -> str:
    """Chemin de FFmpeg : variable `FFMPEG_BIN`, sinon `ffmpeg` dans le PATH."""
    return os.getenv("FFMPEG_BIN") or "ffmpeg"


def extraire_audio(video: Path, audio: Path | None = None) -> Path:
    """Extrait l'audio de `video` en AAC mono 16 kHz (fichier .m4a).

    Ce format suffit à la reconnaissance vocale et reste sous la limite de
    25 Mo de l'API jusqu'à une cinquantaine de minutes de vidéo.
    """
    video = Path(video)
    audio = Path(audio) if audio else video.with_name("audio.m4a")
    commande = [
        binaire_ffmpeg(),
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        str(video),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "aac",
        "-b:a",
        "64k",
        str(audio),
    ]
    try:
        subprocess.run(commande, check=True, capture_output=True, text=True)
    except FileNotFoundError as erreur:
        raise ErreurAudio("FFmpeg est introuvable : installez-le ou renseignez FFMPEG_BIN.") from erreur
    except subprocess.CalledProcessError as erreur:
        detail = (erreur.stderr or "").strip().splitlines()
        raise ErreurAudio("Extraction audio impossible" + (f" : {detail[-1]}" if detail else ".")) from erreur
    return audio


def transcrire(audio: Path, client, modele: str, langue: str | None = None) -> str:
    """Transcrit `audio` avec l'API OpenAI et renvoie le texte.

    `langue` est un code ISO 639-1 (`fr`, `en`…) ; `None` laisse le modèle
    détecter la langue.
    """
    audio = Path(audio)
    if audio.stat().st_size > TAILLE_MAX_API_OCTETS:
        raise ErreurAudio("Audio trop long pour l'API de transcription (25 Mo au plus).")

    options = {"model": modele}
    if langue:
        options["language"] = langue
    with audio.open("rb") as fichier:
        reponse = client.audio.transcriptions.create(file=fichier, **options)
    return reponse.text.strip()
