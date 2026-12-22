"""Fabrique les extraits audio de la démo : deux textes de fiction lus par une
voix de synthèse (Piper) et une musique sans parole calculée ici.

    pip install piper-tts
    python demo/generer_extraits.py <dossier_des_voix> <ffmpeg>

Voix (fichiers .onnx et .onnx.json) : https://huggingface.co/rhasspy/piper-voices
"""

import math
import subprocess
import sys
import tempfile
import wave
from array import array
from pathlib import Path

SORTIE = Path(__file__).resolve().parent.parent / "frontend" / "public" / "demo"

# Texte écrit pour ce dépôt ; Zélie et Brumeval n'existent pas.
PHARE = (
    "Salut, ici Zélie, gardienne du phare de Brumeval. Ce matin, trois mouettes ont volé ma dernière tartine, "
    "alors j'ai décidé de négocier. Première règle : ne jamais montrer le beurre. Deuxième règle : parler "
    "doucement, parce qu'une mouette vexée revient toujours avec ses cousines. Résultat : elles m'ont rendu la "
    "croûte, et moi, j'ai appris à déjeuner à l'intérieur. Et vous, quel animal dirige votre maison ?"
)
# Ésope, traduction de George Fyler Townsend (1867), domaine public.
RENARD = (
    "A famished fox saw some clusters of ripe black grapes hanging from a trellised vine. She resorted to all her "
    "tricks to get at them, but wearied herself in vain, for she could not reach them. At last she turned away, "
    "hiding her disappointment and saying: The grapes are sour, and not ripe as I thought."
)
VOIX = {
    "phare": ("fr_FR-siwis-medium", PHARE),
    "renard": ("en_US-ljspeech-medium", RENARD),
}


def lire_texte(dossier_voix: Path, voix: str, texte: str, chemin: Path) -> None:
    from piper_tts import PiperVoice

    with wave.open(str(chemin), "wb") as fichier:
        PiperVoice.load(str(dossier_voix / f"{voix}.onnx")).synthesize_wav(texte, fichier)


def composer_musique(chemin: Path, frequence: int = 22050) -> None:
    """Quatre accords arpégés, joués deux fois : aucune voix."""
    accords = [
        (220.0, 261.63, 329.63),
        (174.61, 220.0, 261.63),
        (261.63, 329.63, 392.0),
        (196.0, 246.94, 293.66),
    ]
    notes = [note for accord in accords * 2 for note in (*accord, accord[1] * 2)]
    duree = 0.45
    echantillons = array("h")
    for note in notes:
        for i in range(int(duree * frequence)):
            t = i / frequence
            onde = math.sin(2 * math.pi * note * t) + 0.4 * math.sin(4 * math.pi * note * t)
            echantillons.append(int(9000 * onde * math.exp(-4 * t)))
    with wave.open(str(chemin), "wb") as fichier:
        fichier.setnchannels(1)
        fichier.setsampwidth(2)
        fichier.setframerate(frequence)
        fichier.writeframes(echantillons.tobytes())


def main() -> None:
    dossier_voix, ffmpeg = Path(sys.argv[1]), sys.argv[2]
    SORTIE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temporaire:
        for nom in (*VOIX, "musique"):
            wav = Path(temporaire) / f"{nom}.wav"
            if nom == "musique":
                composer_musique(wav)
            else:
                lire_texte(dossier_voix, *VOIX[nom], wav)
            mp3 = SORTIE / f"{nom}.mp3"
            subprocess.run(
                [ffmpeg, "-loglevel", "error", "-y", "-i", wav, "-b:a", "64k", mp3],
                check=True,
            )
            print(mp3.name, mp3.stat().st_size, "octets")


if __name__ == "__main__":
    main()
