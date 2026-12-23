"""Passe les extraits de la démo dans la version installée et enregistre le flux NDJSON.

    python demo/enregistrer.py            # depuis l'environnement du backend

Chaque ligne est celle que l'API enverrait, avec en plus `t_ms`, le temps écoulé
depuis le début. Il faut une clé (OpenAI ou Vertex AI) pour l'étape d'analyse.
"""

import json
import shutil
import sys
import tempfile
import time
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "backend"))

import main  # noqa: E402 — le backend est ajouté au chemin juste au-dessus
from transcription_audio import charger_modele_local  # noqa: E402

SONS = RACINE / "frontend" / "public" / "demo"
DOSSIER = RACINE / "demo" / "flux-local"
EXTRAITS = {"phare": "fr", "renard": "en", "musique": None}


def enregistrer(nom: str, langue: str | None) -> None:
    travail = tempfile.TemporaryDirectory(prefix="subsense-")
    media = Path(shutil.copy(SONS / f"{nom}.mp3", Path(travail.name) / "source.mp3"))
    debut = time.perf_counter()
    lignes = []
    for ligne in main.deroulement_fichier(media, travail, langue):
        evenement = json.loads(ligne)
        evenement["t_ms"] = round((time.perf_counter() - debut) * 1000)
        lignes.append(json.dumps(evenement, ensure_ascii=False))
        if evenement["statut"] in ("erreur", "ignoree"):
            raise SystemExit(f"{nom} : {evenement}")
    (DOSSIER / f"{nom}.ndjson").write_text("\n".join(lignes) + "\n", encoding="utf-8")
    print(f"== {nom}", *lignes, sep="\n")


if __name__ == "__main__":
    moteur = main.moteur_transcription()
    if moteur.nom == "local":
        charger_modele_local(moteur.modele)  # le chargement ne compte pas dans les temps enregistrés
    for nom, langue in EXTRAITS.items():
        enregistrer(nom, langue)
