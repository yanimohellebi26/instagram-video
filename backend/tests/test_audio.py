import subprocess

import pytest

import transcription_audio
from transcription_audio import ErreurAudio, extraire_audio, transcrire


def test_extraction_audio_mono_16khz(ffmpeg, video_synthetique, tmp_path):
    audio = extraire_audio(video_synthetique, tmp_path / "audio.m4a")

    assert audio == tmp_path / "audio.m4a"
    assert audio.stat().st_size > 0
    # `ffmpeg -i` sans sortie décrit les flux sur stderr (code retour non nul).
    description = subprocess.run([ffmpeg, "-hide_banner", "-i", str(audio)], capture_output=True, text=True).stderr
    assert "Video:" not in description
    assert "Audio: aac" in description
    assert "16000 Hz, mono" in description


def test_extraction_audio_chemin_par_defaut(ffmpeg, video_synthetique, tmp_path):
    copie = tmp_path / "video.mp4"
    copie.write_bytes(video_synthetique.read_bytes())

    assert extraire_audio(copie) == tmp_path / "audio.m4a"


def test_fichier_non_video_signale(ffmpeg, tmp_path):
    faux = tmp_path / "video.mp4"
    faux.write_text("pas une vidéo")

    with pytest.raises(ErreurAudio, match="Extraction audio impossible"):
        extraire_audio(faux)


def test_ffmpeg_absent_signale(tmp_path, monkeypatch):
    monkeypatch.setenv("FFMPEG_BIN", str(tmp_path / "ffmpeg-inexistant"))
    video = tmp_path / "video.mp4"
    video.write_bytes(b"x")

    with pytest.raises(ErreurAudio, match="FFmpeg est introuvable"):
        extraire_audio(video)


def test_transcription_transmet_modele_et_langue(faux_client, tmp_path):
    audio = tmp_path / "audio.m4a"
    audio.write_bytes(b"0123456789")

    texte = transcrire(audio, faux_client, "whisper-1", "fr")

    assert texte == "Bonjour à tous."
    nom, options, octets_lus = faux_client.appels[0]
    assert nom == "transcription"
    assert options == {"model": "whisper-1", "language": "fr"}
    assert octets_lus == 10


def test_transcription_sans_langue_laisse_detecter(faux_client, tmp_path):
    audio = tmp_path / "audio.m4a"
    audio.write_bytes(b"x")

    transcrire(audio, faux_client, "whisper-1", None)

    assert "language" not in faux_client.appels[0][1]


def test_transcription_refuse_un_audio_trop_gros(faux_client, tmp_path, monkeypatch):
    monkeypatch.setattr(transcription_audio, "TAILLE_MAX_API_OCTETS", 5)
    audio = tmp_path / "audio.m4a"
    audio.write_bytes(b"0123456789")

    with pytest.raises(ErreurAudio, match="25 Mo"):
        transcrire(audio, faux_client, "whisper-1")
    assert faux_client.appels == []
