"""Import d'un fichier vidéo ou audio local, sans passer par Instagram."""

from pathlib import Path
from typing import BinaryIO

EXTENSIONS_ACCEPTEES = frozenset(
    {".mp4", ".mov", ".webm", ".mkv", ".m4a", ".mp3", ".wav", ".ogg", ".opus", ".flac", ".aac"}
)
TAILLE_MAX_OCTETS = 200 * 1024 * 1024
TAILLE_BLOC = 1024 * 1024


class TypeRefuse(ValueError):
    """L'extension du fichier n'est pas celle d'une vidéo ou d'un audio accepté."""


class FichierTropGros(ValueError):
    """Le fichier dépasse `TAILLE_MAX_OCTETS`."""


def verifier_extension(nom: str | None) -> str:
    extension = Path(nom or "").suffix.lower()
    if extension not in EXTENSIONS_ACCEPTEES:
        acceptees = ", ".join(sorted(e[1:] for e in EXTENSIONS_ACCEPTEES))
        raise TypeRefuse(f"Type de fichier refusé. Formats acceptés : {acceptees}.")
    return extension


def enregistrer_fichier(source: BinaryIO, nom: str | None, dossier: Path) -> Path:
    """Copie `source` dans `dossier` et renvoie le chemin obtenu.

    Seule l'extension du nom d'origine est reprise : le nom envoyé par le
    client ne sert jamais à construire un chemin.
    """
    chemin = Path(dossier) / f"source{verifier_extension(nom)}"
    total = 0
    with chemin.open("wb") as destination:
        while bloc := source.read(TAILLE_BLOC):
            total += len(bloc)
            if total > TAILLE_MAX_OCTETS:
                raise FichierTropGros(f"Fichier trop gros ({TAILLE_MAX_OCTETS // 1024 // 1024} Mo au plus).")
            destination.write(bloc)
    if total == 0:
        raise TypeRefuse("Le fichier est vide.")
    return chemin
