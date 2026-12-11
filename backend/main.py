"""API FastAPI de SubSense.

`POST /analyser` renvoie un flux NDJSON : une ligne JSON par changement
d'état d'une étape (téléchargement, audio, transcription, analyse), pour que
l'interface affiche la progression au fur et à mesure.
"""

import json
import os
import re
import shutil
import tempfile
from collections.abc import Callable, Iterator
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from analyse_contenu import analyser_transcription
from telechargement_video import est_url_instagram, telecharger_depuis_url
from transcription_audio import binaire_ffmpeg, extraire_audio, transcrire

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

MODELE_TRANSCRIPTION_DEFAUT = "whisper-1"
MODELE_ANALYSE_DEFAUT = "gpt-4o-mini"


def cle_openai() -> str:
    return os.getenv("OPENAI_API_KEY", "").strip()


def creer_client():
    """Client OpenAI, ou `None` si aucune clé n'est configurée."""
    cle = cle_openai()
    if not cle:
        return None
    from openai import OpenAI

    return OpenAI(api_key=cle)


app = FastAPI(title="SubSense", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origine.strip()
        for origine in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
        if origine.strip()
    ],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class AnalyseRequest(BaseModel):
    url: str = Field(max_length=500)
    langue: str = "auto"

    @field_validator("url")
    @classmethod
    def verifier_url(cls, valeur: str) -> str:
        if not est_url_instagram(valeur):
            raise ValueError("lien de publication Instagram attendu (reel, post ou IGTV)")
        return valeur.strip()

    @field_validator("langue")
    @classmethod
    def verifier_langue(cls, valeur: str) -> str:
        valeur = valeur.strip().lower()
        if valeur != "auto" and not re.fullmatch(r"[a-z]{2}", valeur):
            raise ValueError("code de langue ISO 639-1 attendu (fr, en…) ou « auto »")
        return valeur


@app.get("/")
def accueil():
    return {"application": "SubSense", "documentation": "/docs"}


@app.get("/sante")
def sante():
    """Indique si les outils nécessaires au pipeline sont disponibles."""
    return {
        "statut": "ok",
        "ffmpeg": shutil.which(binaire_ffmpeg()) is not None,
        "openai": bool(cle_openai()),
    }


def evenement(etape: str, statut: str, **donnees) -> str:
    return json.dumps({"etape": etape, "statut": statut, **donnees}, ensure_ascii=False) + "\n"


def executer(etape: str, action: Callable):
    """Exécute `action` ; renvoie `(valeur, None)` ou `(None, événement d'erreur)`."""
    try:
        return action(), None
    except Exception as erreur:  # noqa: BLE001 — l'erreur est renvoyée au client dans le flux
        message = str(erreur).strip() or type(erreur).__name__
        return None, evenement(etape, "erreur", message=message)


def deroulement(requete: AnalyseRequest) -> Iterator[str]:
    langue = None if requete.langue == "auto" else requete.langue
    client = creer_client()

    # Le dossier de travail (vidéo, audio) est supprimé à la fin du flux,
    # y compris si le client se déconnecte en cours de route.
    with tempfile.TemporaryDirectory(prefix="subsense-") as dossier:
        yield evenement("telechargement", "en_cours")
        video, erreur = executer("telechargement", lambda: telecharger_depuis_url(requete.url, Path(dossier)))
        if erreur:
            yield erreur
            return
        yield evenement("telechargement", "termine", taille_octets=video.stat().st_size)

        yield evenement("audio", "en_cours")
        audio, erreur = executer("audio", lambda: extraire_audio(video))
        if erreur:
            yield erreur
            return
        yield evenement("audio", "termine", taille_octets=audio.stat().st_size)

        if client is None:
            message = "OPENAI_API_KEY absente : étape ignorée."
            yield evenement("transcription", "ignoree", message=message)
            yield evenement("analyse", "ignoree", message=message)
            return

        modele_transcription = os.getenv("OPENAI_TRANSCRIPTION_MODEL", MODELE_TRANSCRIPTION_DEFAUT)
        yield evenement("transcription", "en_cours", modele=modele_transcription)
        texte, erreur = executer("transcription", lambda: transcrire(audio, client, modele_transcription, langue))
        if erreur:
            yield erreur
            return
        yield evenement("transcription", "termine", texte=texte)

        modele_analyse = os.getenv("OPENAI_ANALYSIS_MODEL", MODELE_ANALYSE_DEFAUT)
        yield evenement("analyse", "en_cours", modele=modele_analyse)
        analyse, erreur = executer("analyse", lambda: analyser_transcription(texte, client, modele_analyse, langue))
        if erreur:
            yield erreur
            return
        yield evenement("analyse", "termine", resultat=analyse)


@app.post("/analyser")
def analyser_video(requete: AnalyseRequest):
    return StreamingResponse(deroulement(requete), media_type="application/x-ndjson")
