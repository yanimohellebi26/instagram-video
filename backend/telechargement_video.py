"""Téléchargement d'une vidéo Instagram avec yt-dlp."""

import re
from pathlib import Path

import yt_dlp

# Formats acceptés : /reel/<id>, /reels/<id>, /p/<id>, /tv/<id>,
# éventuellement précédés du nom du compte (/<compte>/reel/<id>).
MOTIF_URL_INSTAGRAM = re.compile(
    r"^https://(?:www\.)?instagram\.com/"
    r"(?:[A-Za-z0-9_.]+/)?"
    r"(?:reels?|p|tv)/[A-Za-z0-9_-]+/?"
    r"(?:\?[^\s#]*)?$"
)

TAILLE_MAX_OCTETS = 200 * 1024 * 1024


class ErreurTelechargement(RuntimeError):
    """La vidéo n'a pas pu être récupérée (lien mort, compte privé, extracteur cassé…)."""


def est_url_instagram(url: str) -> bool:
    """Indique si `url` désigne une publication Instagram (reel, post ou IGTV)."""
    return bool(MOTIF_URL_INSTAGRAM.match(url.strip()))


def telecharger_depuis_url(url: str, dossier: Path) -> Path:
    """Télécharge la vidéo dans `dossier` et renvoie le chemin du fichier obtenu.

    Seules les URL Instagram sont acceptées : le serveur ne doit pas servir
    à télécharger n'importe quel contenu pris en charge par yt-dlp.
    """
    url = url.strip()
    if not est_url_instagram(url):
        raise ValueError(f"URL Instagram invalide : {url!r}")

    options = {
        "outtmpl": str(Path(dossier) / "video.%(ext)s"),
        "format": "best",
        "noplaylist": True,
        "max_filesize": TAILLE_MAX_OCTETS,
        "quiet": True,
        "no_warnings": True,
    }
    try:
        with yt_dlp.YoutubeDL(options) as ydl:
            info = ydl.extract_info(url, download=True)
            chemin = Path(ydl.prepare_filename(info))
    except yt_dlp.utils.DownloadError as erreur:
        raise ErreurTelechargement(str(erreur)) from erreur

    if not chemin.exists():
        raise ErreurTelechargement("yt-dlp n'a produit aucun fichier vidéo.")
    return chemin
