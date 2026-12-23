"""Extraction de la piste audio (FFmpeg) et transcription (faster-whisper ou API OpenAI)."""

import os
import re
import subprocess
from functools import lru_cache
from pathlib import Path

# Limite de taille d'un fichier envoyé à l'API de transcription d'OpenAI.
TAILLE_MAX_API_OCTETS = 25 * 1024 * 1024

# En dessous de cette durée cumulée, le détecteur confond facilement une attaque
# musicale avec une syllabe.
PAROLE_MIN_SECONDES = 1.0

# Segment que Whisper juge lui-même sans parole et peu probable. Seuils réglés sur
# 18 extraits (musique : 0,81 et -0,78 au plus près ; parole : 0,29 au plus haut).
SANS_PAROLE_MIN = 0.6
VRAISEMBLANCE_MAX = -0.7

# Crédits de sous-titrage que Whisper ajoute parfois sans qu'ils soient prononcés :
# ils viennent des sous-titres de ses données d'entraînement.
CREDITS_INVENTES = re.compile(
    r"\s*(?:"
    r"sous-titres? (?:réalisés?|faits?|créés?) par (?:la communauté d['’])?amara\.org"
    r"|sous-titrage (?:st['’] ?501|société radio-canada)"
    r"|subtitles by the amara\.org community"
    r")\s*\.?\s*$",
    re.IGNORECASE,
)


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
        # Un fichier importé ne doit pas pouvoir faire ouvrir une adresse réseau à FFmpeg.
        "-protocol_whitelist",
        "file",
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
    lancer_ffmpeg(commande)
    return audio


def lancer_ffmpeg(commande: list[str]) -> bytes:
    """Exécute FFmpeg et renvoie sa sortie standard."""
    try:
        return subprocess.run(commande, check=True, capture_output=True).stdout
    except FileNotFoundError as erreur:
        raise ErreurAudio("FFmpeg est introuvable : installez-le ou renseignez FFMPEG_BIN.") from erreur
    except subprocess.CalledProcessError as erreur:
        detail = (erreur.stderr or b"").decode(errors="replace").strip().splitlines()
        raise ErreurAudio("Extraction audio impossible" + (f" : {detail[-1]}" if detail else ".")) from erreur


def lire_echantillons(audio: Path):
    """Décode `audio` en échantillons flottants mono 16 kHz, l'entrée de Whisper.

    FFmpeg s'en charge plutôt que le décodeur de faster-whisper, qui dépend de
    PyAV et échoue avec ses versions récentes.
    """
    import numpy as np

    commande = [
        binaire_ffmpeg(),
        "-loglevel",
        "error",
        "-i",
        str(audio),
        "-f",
        "s16le",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-",
    ]
    return np.frombuffer(lancer_ffmpeg(commande), dtype=np.int16).astype(np.float32) / 32768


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


@lru_cache(maxsize=1)
def charger_modele_local(modele: str):
    """Charge un modèle Whisper en int8 sur CPU (téléchargé au premier appel)."""
    from faster_whisper import WhisperModel

    return WhisperModel(modele, device="cpu", compute_type="int8", cpu_threads=4)


def contient_parole(audio: Path) -> bool:
    """Indique si le détecteur Silero trouve au moins `PAROLE_MIN_SECONDES` de parole."""
    from faster_whisper.vad import get_speech_timestamps

    passages = get_speech_timestamps(lire_echantillons(audio))
    return sum(p["end"] - p["start"] for p in passages) >= PAROLE_MIN_SECONDES * 16000


def retirer_credits(texte: str) -> str:
    """Retire en fin de texte un crédit de sous-titrage inventé par Whisper."""
    return CREDITS_INVENTES.sub("", texte).strip()


def segmenter_local(audio: Path, modele: str, langue: str | None = None, filtre_parole: bool = True) -> list[dict]:
    """Transcrit `audio` sur la machine, sans clé ni envoi à un tiers.

    Renvoie une liste de phrases `{debut_s, fin_s, texte, mots}`, où chaque mot est
    daté lui aussi. `filtre_parole` retire les passages sans parole avant la
    transcription, puis les segments que le modèle juge probablement inventés.
    """
    segments, _ = charger_modele_local(modele).transcribe(
        lire_echantillons(audio),
        language=langue,
        vad_filter=filtre_parole,
        condition_on_previous_text=False,
        word_timestamps=True,
    )
    gardes = [s for s in segments if not (filtre_parole and est_invente(s))]
    return decouper_phrases([mot for s in gardes for mot in s.words])


def decouper_phrases(mots) -> list[dict]:
    """Regroupe les mots datés de Whisper en phrases, coupées à la ponctuation forte."""
    phrases, courante = [], []
    for mot in mots:
        courante.append(mot)
        if mot.word.rstrip(" »\"'").endswith((".", "!", "?", "…")):
            phrases.append(courante)
            courante = []
    if courante:
        phrases.append(courante)
    return [
        {
            "debut_s": round(float(phrase[0].start), 2),
            "fin_s": round(float(phrase[-1].end), 2),
            "texte": "".join(mot.word for mot in phrase).strip(),
            "mots": [
                {"debut_s": round(float(m.start), 2), "fin_s": round(float(m.end), 2), "texte": m.word.strip()}
                for m in phrase
            ],
        }
        for phrase in phrases
    ]


def nettoyer_phrases(phrases: list[dict]) -> list[dict]:
    """Applique `retirer_credits` à la dernière phrase, et la supprime s'il n'en reste rien."""
    if not phrases:
        return phrases
    *debut, derniere = phrases
    texte = retirer_credits(derniere["texte"])
    if not texte:
        return debut
    return [*debut, {**derniere, "texte": texte, "mots": derniere["mots"][: len(texte.split())]}]


def est_invente(segment) -> bool:
    return segment.no_speech_prob > SANS_PAROLE_MIN and segment.avg_logprob < VRAISEMBLANCE_MAX
