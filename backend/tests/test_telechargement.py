import pytest
import yt_dlp

import telechargement_video
from telechargement_video import ErreurTelechargement, est_url_instagram, telecharger_depuis_url


@pytest.mark.parametrize(
    "url",
    [
        "https://www.instagram.com/reel/C1a2B3c4D5e/",
        "https://instagram.com/reel/C1a2B3c4D5e",
        "https://www.instagram.com/reels/C1a2B3c4D5e/",
        "https://www.instagram.com/p/C1a2B3c4D5e/",
        "https://www.instagram.com/tv/C1a2B3c4D5e/",
        "https://www.instagram.com/un.compte_test/reel/C1a2B3c4D5e/",
        "https://www.instagram.com/reel/C1a2B3c4D5e/?igsh=MWQ1ZGUxMzBkMA==",
        "  https://www.instagram.com/reel/C1a2B3c4D5e/  ",
    ],
)
def test_url_instagram_acceptee(url):
    assert est_url_instagram(url)


@pytest.mark.parametrize(
    "url",
    [
        "",
        "http://www.instagram.com/reel/C1a2B3c4D5e/",  # http en clair
        "https://www.instagram.com/",
        "https://www.instagram.com/un.compte_test/",  # profil, pas une publication
        "https://www.instagram.com/stories/un.compte_test/123/",
        "https://www.instagram.com.exemple.net/reel/C1a2B3c4D5e/",
        "https://exemple.net/?u=https://www.instagram.com/reel/C1a2B3c4D5e/",
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "file:///etc/passwd",
        "https://www.instagram.com/reel/C1a2B3c4D5e/ https://exemple.net",
    ],
)
def test_url_non_instagram_refusee(url):
    assert not est_url_instagram(url)


def test_url_invalide_refusee_sans_appeler_yt_dlp(tmp_path, monkeypatch):
    def interdit(*args, **kwargs):
        raise AssertionError("yt-dlp ne doit pas être appelé")

    monkeypatch.setattr(telechargement_video.yt_dlp, "YoutubeDL", interdit)
    with pytest.raises(ValueError, match="URL Instagram invalide"):
        telecharger_depuis_url("https://exemple.net/video.mp4", tmp_path)


class FauxYoutubeDL:
    """Remplace yt_dlp.YoutubeDL : écrit un faux fichier au lieu de télécharger."""

    options_recues = None

    def __init__(self, options):
        FauxYoutubeDL.options_recues = options
        self.options = options

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def extract_info(self, url, download):
        assert download is True
        return {"id": "C1a2B3c4D5e", "ext": "mp4"}

    def prepare_filename(self, info):
        chemin = self.options["outtmpl"].replace("%(ext)s", info["ext"])
        with open(chemin, "wb") as fichier:
            fichier.write(b"video")
        return chemin


def test_telechargement_dans_le_dossier_demande(tmp_path, monkeypatch):
    monkeypatch.setattr(telechargement_video.yt_dlp, "YoutubeDL", FauxYoutubeDL)

    chemin = telecharger_depuis_url("https://www.instagram.com/reel/C1a2B3c4D5e/", tmp_path)

    assert chemin == tmp_path / "video.mp4"
    assert chemin.read_bytes() == b"video"
    assert FauxYoutubeDL.options_recues["noplaylist"] is True
    assert FauxYoutubeDL.options_recues["max_filesize"] == telechargement_video.TAILLE_MAX_OCTETS


def test_erreur_yt_dlp_convertie(tmp_path, monkeypatch):
    class YoutubeDLEnEchec(FauxYoutubeDL):
        def extract_info(self, url, download):
            raise yt_dlp.utils.DownloadError("ERROR: [Instagram] C1a2B3c4D5e: login required")

    monkeypatch.setattr(telechargement_video.yt_dlp, "YoutubeDL", YoutubeDLEnEchec)
    with pytest.raises(ErreurTelechargement, match="login required"):
        telecharger_depuis_url("https://www.instagram.com/reel/C1a2B3c4D5e/", tmp_path)
