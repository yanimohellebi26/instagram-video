"""Mesure le transcripteur de l'application, avec et sans filtre de parole.

- Taux d'erreur de mots (WER) sur FLEURS (test, français et anglais), avec et
  sans musique ajoutée ;
- taux de texte inventé sur des extraits sans parole.

Chaque extrait suit le chemin de l'application : `extraire_audio` (AAC mono
16 kHz), puis `main.transcrire_audio`, avec `FILTRE_PAROLE` à 0 puis à 1.

Essai :  python evaluation/evaluer_transcription.py -n 4 --modeles small
Complet : voir evaluation/README.md (corpus MUSAN et GPU conseillés).
"""

import argparse
import csv
import json
import math
import os
import platform
import random
import re
import sys
import tarfile
import tempfile
import unicodedata
import urllib.request
import wave
from importlib.metadata import version
from pathlib import Path

import numpy as np

RACINE = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(RACINE / "backend"), str(RACINE / "demo")]

import main  # noqa: E402
import transcription_audio  # noqa: E402
from generer_extraits import composer_musique  # noqa: E402
from moteurs import Moteur  # noqa: E402

REVISION_FLEURS = "70bb2e84b976b7e960aa89f1c648e09c59f894dd"
FLEURS = f"https://huggingface.co/datasets/google/fleurs/resolve/{REVISION_FLEURS}/data"
LANGUES = {"fr": "fr_fr", "en": "en_us"}
FREQUENCE = 16000
DUREE_SANS_PAROLE = 12


def normaliser(texte: str) -> list[str]:
    """Mots en minuscules, sans ponctuation ; l'apostrophe sépare deux mots."""
    texte = unicodedata.normalize("NFKC", texte).lower()
    return re.findall(r"[^\W_]+", texte)


def erreurs(reference: list[str], hypothese: list[str]) -> int:
    """Distance d'édition en mots."""
    ligne = list(range(len(hypothese) + 1))
    for i, mot in enumerate(reference, 1):
        precedent, ligne[0] = ligne[0], i
        for j, autre in enumerate(hypothese, 1):
            precedent, ligne[j] = ligne[j], min(ligne[j] + 1, ligne[j - 1] + 1, precedent + (mot != autre))
    return ligne[-1]


def wer_et_intervalle(paires: list[tuple[int, int]], tirages: int = 2000) -> dict:
    """WER du corpus et intervalle à 95 % par bootstrap sur les extraits."""
    tableau = np.array(paires, dtype=float)
    indices = np.random.default_rng(0).integers(0, len(tableau), (tirages, len(tableau)))
    sommes = tableau[indices].sum(axis=1)
    bas, haut = np.percentile(sommes[:, 0] / sommes[:, 1], [2.5, 97.5])
    total = tableau.sum(axis=0)
    return {"valeur": total[0] / total[1], "ic95": [bas, haut], "extraits": len(paires), "mots": int(total[1])}


def proportion(succes: int, n: int) -> dict:
    """Proportion et intervalle de Wilson à 95 %."""
    z, p = 1.96, succes / n
    centre, marge = p + z * z / (2 * n), z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    d = 1 + z * z / n
    return {"valeur": p, "ic95": [max(0, (centre - marge) / d), min(1, (centre + marge) / d)], "extraits": n}


def charger_fleurs(langue: str, n: int, dossier: Path) -> list[tuple[Path, str]]:
    """`n` premières phrases distinctes de l'archive de test (lecture en flux, arrêt dès que possible)."""
    base = f"{FLEURS}/{LANGUES[langue]}"
    with urllib.request.urlopen(f"{base}/test.tsv", timeout=60) as reponse:
        lignes = csv.reader(reponse.read().decode().splitlines(), delimiter="\t", quoting=csv.QUOTE_NONE)
        textes = {ligne[1]: (ligne[0], ligne[2]) for ligne in lignes}
    extraits, vues = [], set()
    with (
        urllib.request.urlopen(f"{base}/audio/test.tar.gz", timeout=60) as reponse,
        tarfile.open(fileobj=reponse, mode="r|gz") as archive,
    ):
        for membre in archive:
            phrase, texte = textes.get(Path(membre.name).name, (None, None))
            if not membre.isfile() or phrase is None or phrase in vues:
                continue
            vues.add(phrase)
            chemin = dossier / f"{langue}-{len(extraits)}.wav"
            chemin.write_bytes(archive.extractfile(membre).read())
            extraits.append((chemin, texte))
            if len(extraits) == n:
                break
    if len(extraits) < n:
        print(f"{langue} : seulement {len(extraits)} phrases distinctes disponibles", file=sys.stderr)
    return extraits


def fichiers_musan(musan: Path) -> tuple[list[Path], list[Path]]:
    """Musiques annotées sans voix, et bruits."""
    musiques = []
    for annotations in sorted(musan.glob("music/*/ANNOTATIONS")):
        for ligne in annotations.read_text().splitlines():
            champs = ligne.split()
            chemin = annotations.parent / f"{champs[0]}.wav" if champs else None
            if chemin and "N" in champs[2:3] and chemin.exists():
                musiques.append(chemin)
    bruits = sorted(musan.glob("noise/*/*.wav"))
    if not musiques or not bruits:
        raise SystemExit(f"MUSAN introuvable ou incomplet dans {musan}")
    return musiques, bruits


def ecrire(chemin: Path, x: np.ndarray) -> Path:
    with wave.open(str(chemin), "wb") as fichier:
        fichier.setnchannels(1)
        fichier.setsampwidth(2)
        fichier.setframerate(FREQUENCE)
        fichier.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())
    return chemin


def passage(x: np.ndarray, longueur: int, alea: random.Random) -> np.ndarray:
    """Passage de `longueur` échantillons, au hasard, en boucle si `x` est trop court."""
    if len(x) < longueur:
        x = np.tile(x, math.ceil(longueur / len(x)))
    debut = alea.randint(0, len(x) - longueur)
    return x[debut : debut + longueur]


def melanger(parole: np.ndarray, musique: np.ndarray, rapport_db: float) -> np.ndarray:
    puissance = float(np.mean(musique**2)) or 1e-9
    gain = math.sqrt(float(np.mean(parole**2)) / (puissance * 10 ** (rapport_db / 10)))
    x = parole + gain * musique
    return x / max(1.0, float(np.abs(x).max()))


def preparer(options, dossier: Path) -> tuple[dict, dict]:
    """Extraits parlés `{(langue, condition): [(audio, texte)]}` et sans parole `{type: [audio]}`."""
    alea, bruit = random.Random(0), np.random.default_rng(0)
    lire = transcription_audio.lire_echantillons
    if options.musan:
        musiques, bruits = fichiers_musan(options.musan)
    else:
        composer_musique(dossier / "synthese.wav")
        musiques, bruits = [dossier / "synthese.wav"], []

    def en_aac(x: np.ndarray, nom: str) -> Path:
        return transcription_audio.extraire_audio(ecrire(dossier / f"{nom}.wav", x), dossier / f"{nom}.m4a")

    parles = {}
    for langue in LANGUES:
        propres, melanges = [], []
        for i, (chemin, texte) in enumerate(charger_fleurs(langue, options.n, dossier)):
            x = lire(chemin)
            musique = passage(lire(alea.choice(musiques)), len(x), alea)
            propres.append((en_aac(x, f"{langue}-{i}-propre"), texte))
            melanges.append((en_aac(melanger(x, musique, options.rapport_db), f"{langue}-{i}-musique"), texte))
        parles[langue, "propre"], parles[langue, "musique"] = propres, melanges

    longueur = DUREE_SANS_PAROLE * FREQUENCE
    sans_parole = {"musique": [], "bruit": [], "silence": []}
    for i in range(options.n):
        musique = passage(lire(alea.choice(musiques)), longueur, alea)
        fond = passage(lire(alea.choice(bruits)), longueur, alea) if bruits else 0.05 * bruit.standard_normal(longueur)
        # Souffle très faible plutôt que des zéros, comme un micro ouvert.
        silence = 0.0005 * bruit.standard_normal(longueur)
        for nom, x in (("musique", musique), ("bruit", fond), ("silence", silence)):
            sans_parole[nom].append(en_aac(x, f"sans-parole-{nom}-{i}"))
    return parles, sans_parole


def mesurer(modele: str, options, parles: dict, sans_parole: dict) -> dict:
    from faster_whisper import WhisperModel

    # Le réglage de l'application est « int8 sur CPU » ; seul le matériel change ici.
    whisper = WhisperModel(modele, device=options.materiel, compute_type=options.calcul, cpu_threads=4)
    transcription_audio.charger_modele_local = lambda _: whisper
    moteur = Moteur("local", modele)
    sorties = {}
    for filtre in ("0", "1"):
        os.environ["FILTRE_PAROLE"] = filtre
        cle = "avec_filtre" if filtre == "1" else "sans_filtre"
        resultat = {"wer": {}, "parole_supprimee": {}, "texte_invente": {}, "exemples_inventes": []}
        for (langue, condition), extraits in parles.items():
            paires, vides = [], 0
            for audio, texte in extraits:
                hypothese = main.transcrire_audio(audio, moteur, langue)
                reference = normaliser(texte)
                paires.append((erreurs(reference, normaliser(hypothese)), len(reference)))
                vides += not hypothese
            resultat["wer"][f"{langue}/{condition}"] = wer_et_intervalle(paires)
            resultat["parole_supprimee"][f"{langue}/{condition}"] = proportion(vides, len(paires))
        for nom, audios in sans_parole.items():
            textes = [main.transcrire_audio(audio, moteur, None) for audio in audios]
            inventes = [t for t in textes if normaliser(t)]
            resultat["texte_invente"][nom] = proportion(len(inventes), len(textes))
            resultat["exemples_inventes"] += [f"{nom} : {t[:120]}" for t in inventes[:5]]
        sorties[cle] = resultat
        print(modele, cle, json.dumps(resultat, ensure_ascii=False, default=float), flush=True)
    return sorties


def rapport(donnees: dict) -> str:
    def cellule(m: dict) -> str:
        bas, haut = (100 * v for v in m["ic95"])
        return f"{100 * m['valeur']:.1f} % [{bas:.1f} ; {haut:.1f}]"

    c = donnees["configuration"]
    lignes = [
        "# Transcription : résultats mesurés",
        "",
        f"{c['n']} extraits au plus par langue et par type ; musique : {c['musique']} à {c['rapport_db']} dB ; "
        f"calcul {c['calcul']} sur {c['materiel']} ; faster-whisper {c['faster_whisper']}. "
        "Entre crochets, l'intervalle de confiance à 95 %.",
    ]
    if c["n"] < 200:
        lignes += ["", "**Essai du script, échantillon trop petit pour conclure.**"]
    for titre, mesure in (
        ("Taux d'erreur de mots", "wer"),
        ("Extraits parlés rendus vides", "parole_supprimee"),
        ("Texte inventé sans parole", "texte_invente"),
    ):
        lignes += ["", f"## {titre}", "", "| Modèle | Extraits | Sans filtre | Avec filtre |", "|---|---|---|---|"]
        for modele, s in donnees["modeles"].items():
            for cle in s["sans_filtre"][mesure]:
                sans, avec = s["sans_filtre"][mesure][cle], s["avec_filtre"][mesure][cle]
                lignes.append(f"| {modele} | {cle} (n = {sans['extraits']}) | {cellule(sans)} | {cellule(avec)} |")
    return "\n".join(lignes) + "\n"


def lancer() -> None:
    analyseur = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    analyseur.add_argument("-n", type=int, default=200, help="extraits par langue et par type sans parole")
    analyseur.add_argument("--modeles", nargs="+", default=["small", "large-v3"])
    analyseur.add_argument("--musan", type=Path, help="dossier MUSAN ; sinon musique et bruit de synthèse")
    analyseur.add_argument("--rapport-db", type=float, default=5.0, help="niveau de la parole par rapport à la musique")
    analyseur.add_argument("--materiel", default="cpu", choices=["cpu", "cuda"])
    analyseur.add_argument("--calcul", default="int8")
    analyseur.add_argument("--sortie", type=Path, default=RACINE / "evaluation" / "resultats")
    options = analyseur.parse_args()

    donnees = {
        "configuration": {
            "n": options.n,
            "fleurs": REVISION_FLEURS,
            "musique": "MUSAN sans voix" if options.musan else "synthèse",
            "rapport_db": options.rapport_db,
            "materiel": options.materiel,
            "calcul": options.calcul,
            "faster_whisper": version("faster-whisper"),
            "ctranslate2": version("ctranslate2"),
            "python": platform.python_version(),
        },
        "modeles": {},
    }
    options.sortie.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="subsense-eval-") as dossier:
        parles, sans_parole = preparer(options, Path(dossier))
        for modele in options.modeles:
            donnees["modeles"][modele] = mesurer(modele, options, parles, sans_parole)
            # Écrit après chaque modèle : une interruption ne perd pas les précédents.
            texte = json.dumps(donnees, ensure_ascii=False, indent=2, default=float)
            (options.sortie / "resultats.json").write_text(texte + "\n", encoding="utf-8")
            (options.sortie / "RAPPORT.md").write_text(rapport(donnees), encoding="utf-8")
    print(rapport(donnees))


if __name__ == "__main__":
    lancer()
