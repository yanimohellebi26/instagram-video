"""API FastAPI de SubSense.

`POST /analyser` (lien Instagram) et `POST /analyser-fichier` (vidéo ou audio
local) renvoient un flux NDJSON : une ligne JSON par changement d'état d'une
étape (téléchargement ou import, audio, transcription, analyse), pour que
l'interface affiche la progression au fur et à mesure.
"""

import json
import os
import re
import shutil
import tempfile
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Annotated

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field, field_validator

import import_fichier
from analyse_contenu import analyser_transcription
from import_fichier import FichierTropGros, TypeRefuse, enregistrer_fichier
from moteurs import Moteur, lire, moteur_analyse, moteur_transcription, nom_moteur_analyse, nom_moteur_transcription
from telechargement_video import est_url_instagram, telecharger_depuis_url
from transcription_audio import (
    binaire_ffmpeg,
    contient_parole,
    extraire_audio,
    nettoyer_phrases,
    retirer_credits,
    segmenter_local,
    transcrire,
)

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

app = FastAPI(title="SubSense", version="0.4.0")
# Marge pour les en-têtes du formulaire autour du fichier.
MARGE_FORMULAIRE = 1024 * 1024


@app.middleware("http")
async def refuser_corps_trop_gros(request: Request, call_next):
    """Refuse un envoi trop gros sur sa taille annoncée, avant de lire le corps."""
    taille = request.headers.get("content-length", "")
    if taille.isdigit() and int(taille) > import_fichier.TAILLE_MAX_OCTETS + MARGE_FORMULAIRE:
        return JSONResponse({"detail": "Fichier trop gros."}, status_code=413)
    return await call_next(request)


# Ajouté en dernier, donc à l'extérieur : le refus ci-dessus porte aussi les en-têtes CORS.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origine.strip() for origine in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if origine.strip()
    ],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


def normaliser_langue(valeur: str) -> str:
    valeur = valeur.strip().lower()
    if valeur != "auto" and not re.fullmatch(r"[a-z]{2}", valeur):
        raise ValueError("code de langue ISO 639-1 attendu (fr, en…) ou « auto »")
    return valeur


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
        return normaliser_langue(valeur)


@app.get("/")
def accueil():
    return {"application": "SubSense", "documentation": "/docs"}


@app.get("/sante")
def sante():
    """Indique si les outils nécessaires au pipeline sont disponibles."""
    return {
        "statut": "ok",
        "ffmpeg": shutil.which(binaire_ffmpeg()) is not None,
        "transcription": nom_moteur_transcription(),
        "analyse": nom_moteur_analyse(),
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


def transcrire_phrases(audio: Path, moteur: Moteur, langue: str | None) -> tuple[str, list[dict] | None]:
    """Texte, et phrases datées si le moteur les donne (`None` avec l'API d'OpenAI)."""
    # Whisper invente du texte sur de la musique ou du silence : sans parole
    # détectée, l'audio ne lui est pas envoyé.
    filtre = lire("FILTRE_PAROLE", "1") != "0"
    if filtre and not contient_parole(audio):
        return "", []
    if moteur.nom == "local":
        phrases = segmenter_local(audio, moteur.modele, langue, filtre)
        if filtre:
            phrases = nettoyer_phrases(phrases)
        return " ".join(p["texte"] for p in phrases), phrases
    texte = transcrire(audio, moteur.client, moteur.modele, langue)
    return (retirer_credits(texte) if filtre else texte), None


def transcrire_audio(audio: Path, moteur: Moteur, langue: str | None) -> str:
    return transcrire_phrases(audio, moteur, langue)[0]


def traiter(media: Path, langue: str | None) -> Iterator[str]:
    """Étapes communes au lien et au fichier : audio, transcription, analyse."""
    yield evenement("audio", "en_cours")
    audio, erreur = executer("audio", lambda: extraire_audio(media))
    if erreur:
        yield erreur
        return
    yield evenement("audio", "termine", taille_octets=audio.stat().st_size)

    moteur, erreur = executer("transcription", moteur_transcription)
    if erreur:
        yield erreur
        return
    yield evenement("transcription", "en_cours", moteur=moteur.nom, modele=moteur.modele)
    transcription, erreur = executer("transcription", lambda: transcrire_phrases(audio, moteur, langue))
    if erreur:
        yield erreur
        return
    texte, phrases = transcription
    yield evenement("transcription", "termine", texte=texte, **({} if phrases is None else {"segments": phrases}))

    moteur, erreur = executer("analyse", moteur_analyse)
    if erreur:
        yield erreur
        return
    if moteur is None:
        yield evenement("analyse", "ignoree", message="Aucune clé OpenAI ni Vertex AI : étape ignorée.")
        return
    yield evenement("analyse", "en_cours", moteur=moteur.nom, modele=moteur.modele)
    analyse, erreur = executer(
        "analyse", lambda: analyser_transcription(texte, moteur.client, moteur.modele, langue, **moteur.options)
    )
    if erreur:
        yield erreur
        return
    yield evenement("analyse", "termine", resultat=analyse)


def deroulement_lien(url: str, langue: str | None) -> Iterator[str]:
    # Le dossier de travail (vidéo, audio) est supprimé à la fin du flux,
    # y compris si le client se déconnecte en cours de route.
    with tempfile.TemporaryDirectory(prefix="subsense-") as dossier:
        yield evenement("telechargement", "en_cours")
        video, erreur = executer("telechargement", lambda: telecharger_depuis_url(url, Path(dossier)))
        if erreur:
            yield erreur
            return
        yield evenement("telechargement", "termine", taille_octets=video.stat().st_size)
        yield from traiter(video, langue)


def deroulement_fichier(media: Path, dossier: tempfile.TemporaryDirectory, langue: str | None) -> Iterator[str]:
    with dossier:
        yield evenement("import", "termine", taille_octets=media.stat().st_size)
        yield from traiter(media, langue)


def repondre(flux: Iterator[str]) -> StreamingResponse:
    return StreamingResponse(flux, media_type="application/x-ndjson")


def langue_ou_auto(valeur: str) -> str | None:
    return None if valeur == "auto" else valeur


@app.post("/analyser")
def analyser_video(requete: AnalyseRequest):
    return repondre(deroulement_lien(requete.url, langue_ou_auto(requete.langue)))


@app.post("/analyser-fichier")
def analyser_fichier(fichier: Annotated[UploadFile, File()], langue: Annotated[str, Form()] = "auto"):
    """Analyse un fichier vidéo ou audio envoyé en `multipart/form-data`."""
    try:
        langue = normaliser_langue(langue)
    except ValueError as erreur:
        raise HTTPException(422, str(erreur)) from erreur

    # Copie faite avant de répondre : le fichier envoyé peut être fermé dès que
    # la réponse commence. En cas de refus, le dossier est supprimé tout de suite.
    dossier = tempfile.TemporaryDirectory(prefix="subsense-")
    try:
        media = enregistrer_fichier(fichier.file, fichier.filename, Path(dossier.name))
    except (TypeRefuse, FichierTropGros) as erreur:
        dossier.cleanup()
        raise HTTPException(415 if isinstance(erreur, TypeRefuse) else 413, str(erreur)) from erreur
    except BaseException:
        dossier.cleanup()
        raise
    return repondre(deroulement_fichier(media, dossier, langue_ou_auto(langue)))
