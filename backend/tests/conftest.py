import json
import shutil
import subprocess
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

import main
from moteurs import Moteur


@pytest.fixture(scope="session")
def chemin_ffmpeg():
    """FFmpeg du système, sinon celui d'imageio-ffmpeg ; test ignoré si aucun."""
    chemin = shutil.which("ffmpeg")
    if chemin is None:
        try:
            import imageio_ffmpeg
        except ImportError:
            pytest.skip("FFmpeg indisponible (installez-le ou `pip install imageio-ffmpeg`)")
        chemin = imageio_ffmpeg.get_ffmpeg_exe()
    return chemin


@pytest.fixture
def ffmpeg(chemin_ffmpeg, monkeypatch):
    monkeypatch.setenv("FFMPEG_BIN", chemin_ffmpeg)
    return chemin_ffmpeg


@pytest.fixture(scope="session")
def video_synthetique(chemin_ffmpeg, tmp_path_factory):
    """Vidéo MP4 de 2 s (image noire + bip à 440 Hz en stéréo 44,1 kHz)."""
    chemin = tmp_path_factory.mktemp("media") / "source.mp4"
    subprocess.run(
        [
            chemin_ffmpeg,
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=64x64:r=10:d=2",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=44100:duration=2",
            "-ac",
            "2",
            "-c:v",
            "mpeg4",
            "-c:a",
            "aac",
            "-shortest",
            str(chemin),
        ],
        check=True,
    )
    return chemin


class FauxClientOpenAI:
    """Imite `client.audio.transcriptions` et `client.chat.completions`."""

    def __init__(self, texte="  Bonjour à tous.\n", analyse=None):
        self.texte = texte
        self.analyse = (
            analyse
            if analyse is not None
            else {
                "resume": "Une salutation.",
                "themes": ["accueil"],
                "ton": "amical",
                "style_communication": "direct",
                "traits_percus": ["chaleureux"],
                "public_cible": "grand public",
            }
        )
        self.appels = []
        self.audio = SimpleNamespace(transcriptions=SimpleNamespace(create=self._transcrire))
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._completer))

    def _transcrire(self, file, **options):
        self.appels.append(("transcription", options, len(file.read())))
        return SimpleNamespace(text=self.texte)

    def _completer(self, **options):
        self.appels.append(("chat", options))
        message = SimpleNamespace(content=json.dumps(self.analyse, ensure_ascii=False))
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])


@pytest.fixture
def faux_client():
    return FauxClientOpenAI()


VARIABLES = (
    "OPENAI_API_KEY",
    "OPENAI_TRANSCRIPTION_MODEL",
    "OPENAI_ANALYSIS_MODEL",
    "VERTEX_API_KEY",
    "VERTEX_PROJECT",
    "VERTEX_LOCATION",
    "GEMINI_MODEL",
    "MOTEUR_TRANSCRIPTION",
    "MOTEUR_ANALYSE",
    "WHISPER_LOCAL_MODEL",
    "FILTRE_PAROLE",
)


@pytest.fixture
def environnement_vide(monkeypatch):
    """Un `.env` local ne doit ni changer un résultat ni déclencher un appel facturé."""
    for variable in VARIABLES:
        monkeypatch.delenv(variable, raising=False)


@pytest.fixture
def client(environnement_vide, monkeypatch):
    """API sans clé ; la transcription locale est simulée (aucun modèle téléchargé)."""
    monkeypatch.setattr(main, "contient_parole", lambda audio: True)

    def segmenter(audio, modele, langue, filtre):
        return [{"debut_s": 0.0, "fin_s": 1.0, "texte": f"local {modele} {langue}", "mots": []}]

    monkeypatch.setattr(main, "segmenter_local", segmenter)
    return TestClient(main.app)


@pytest.fixture
def moteurs_openai(monkeypatch, faux_client):
    monkeypatch.setattr(main, "moteur_transcription", lambda: Moteur("openai", "modele-transcription", faux_client))
    monkeypatch.setattr(main, "moteur_analyse", lambda: Moteur("openai", "modele-analyse", faux_client))
    return faux_client
