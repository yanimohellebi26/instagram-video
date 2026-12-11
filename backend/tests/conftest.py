import json
import shutil
import subprocess
from types import SimpleNamespace

import pytest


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
