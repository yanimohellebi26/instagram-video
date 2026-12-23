import subprocess
from pathlib import Path
from types import SimpleNamespace

import pytest

import transcription_audio
from transcription_audio import (
    ErreurAudio,
    contient_parole,
    extraire_audio,
    lire_echantillons,
    nettoyer_phrases,
    retirer_credits,
    segmenter_local,
    transcrire,
)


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


def test_echantillons_mono_16khz(ffmpeg, video_synthetique):
    echantillons = lire_echantillons(video_synthetique)
    assert echantillons.dtype == "float32"
    assert 1.9 * 16000 < len(echantillons) < 2.1 * 16000
    assert 0 < abs(echantillons).max() <= 1


def test_un_bip_n_est_pas_de_la_parole(ffmpeg, video_synthetique):
    # Vrai détecteur Silero, livré dans le paquet faster-whisper.
    assert not contient_parole(video_synthetique)


def test_parole_et_musique_distinguees(ffmpeg):
    demo = Path(__file__).resolve().parents[2] / "frontend" / "public" / "demo"
    assert contient_parole(demo / "phare.mp3")
    assert not contient_parole(demo / "musique.mp3")


@pytest.mark.parametrize(
    "texte, attendu",
    [
        ("Et vous ? Sous-titres réalisés par la communauté d'Amara.org", "Et vous ?"),
        ("Sous-titrage ST' 501", ""),
        ("The end. Subtitles by the Amara.org community", "The end."),
        # Prononcé pour de bon, ou au milieu du propos : le texte reste intact.
        ("Thanks for watching!", "Thanks for watching!"),
        ("Amara.org sert à sous-titrer des vidéos.", "Amara.org sert à sous-titrer des vidéos."),
    ],
)
def test_credits_de_sous_titrage_retires(texte, attendu):
    assert retirer_credits(texte) == attendu


def mots(texte, debut=0.0):
    """Mots datés comme ceux de faster-whisper : une espace en tête, 0,5 s chacun."""
    return [
        SimpleNamespace(word=f" {mot}", start=debut + i / 2, end=debut + (i + 1) / 2)
        for i, mot in enumerate(texte.split())
    ]


@pytest.mark.parametrize("filtre, attendu", [(True, "Bonjour. À demain."), (False, "Bonjour. You À demain.")])
def test_segment_juge_sans_parole_retire(ffmpeg, video_synthetique, monkeypatch, filtre, attendu):
    segments = [
        SimpleNamespace(words=mots("Bonjour."), no_speech_prob=0.04, avg_logprob=-0.25),
        SimpleNamespace(words=mots("You", 1), no_speech_prob=0.87, avg_logprob=-0.94),
        # Peu vraisemblable, mais prononcé : gardé.
        SimpleNamespace(words=mots("À demain.", 2), no_speech_prob=0.1, avg_logprob=-0.9),
    ]
    modele = SimpleNamespace(transcribe=lambda audio, **options: (iter(segments), None))
    monkeypatch.setattr(transcription_audio, "charger_modele_local", lambda nom: modele)
    phrases = segmenter_local(video_synthetique, "small", "fr", filtre)
    assert " ".join(p["texte"] for p in phrases) == attendu


def test_phrases_coupees_a_la_ponctuation():
    phrases = transcription_audio.decouper_phrases(mots("Salut à tous. Et vous ?"))
    assert [(p["texte"], p["debut_s"], p["fin_s"]) for p in phrases] == [
        ("Salut à tous.", 0.0, 1.5),
        ("Et vous ?", 1.5, 3.0),
    ]
    assert phrases[1]["mots"][0] == {"debut_s": 1.5, "fin_s": 2.0, "texte": "Et"}


def test_credits_retires_des_phrases():
    phrases = transcription_audio.decouper_phrases(
        mots("Au revoir. Sous-titres réalisés par la communauté d'Amara.org")
    )
    assert [p["texte"] for p in nettoyer_phrases(phrases)] == ["Au revoir."]
    assert nettoyer_phrases([]) == []
