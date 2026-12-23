"""Tests de l'API : le téléchargement est simulé (aucun accès à Instagram),
l'extraction audio passe par le vrai FFmpeg, les moteurs de transcription et d'analyse sont simulés."""

import shutil

import pytest
from outils import etapes, lire_flux

import main
from telechargement_video import ErreurTelechargement

URL = "https://www.instagram.com/reel/C1a2B3c4D5e/"


@pytest.fixture
def faux_telechargement(monkeypatch, video_synthetique):
    """Copie la vidéo synthétique dans le dossier de travail et retient ce dossier."""
    dossiers = []

    def telecharger(url, dossier):
        dossiers.append(dossier)
        destination = dossier / "video.mp4"
        shutil.copy(video_synthetique, destination)
        return destination

    monkeypatch.setattr(main, "telecharger_depuis_url", telecharger)
    return dossiers


def test_sante(client):
    reponse = client.get("/sante")
    assert reponse.status_code == 200
    assert reponse.json()["transcription"] == "local"
    assert reponse.json()["analyse"] is None


@pytest.mark.parametrize(
    "corps, champ",
    [
        ({"url": "https://exemple.net/video.mp4"}, "url"),
        ({"url": URL, "langue": "français"}, "langue"),
        ({"langue": "fr"}, "url"),
    ],
)
def test_requete_invalide_refusee(client, corps, champ):
    reponse = client.post("/analyser", json=corps)
    assert reponse.status_code == 422
    assert reponse.json()["detail"][0]["loc"][-1] == champ


def test_sans_cle_transcription_locale_et_analyse_ignoree(client, ffmpeg, faux_telechargement):
    evenements = lire_flux(client.post("/analyser", json={"url": URL, "langue": "fr"}))

    assert etapes(evenements) == [
        ("telechargement", "en_cours"),
        ("telechargement", "termine"),
        ("audio", "en_cours"),
        ("audio", "termine"),
        ("transcription", "en_cours"),
        ("transcription", "termine"),
        ("analyse", "ignoree"),
    ]
    assert evenements[5]["texte"] == "local small fr"
    assert evenements[5]["segments"][0]["fin_s"] == 1.0
    assert evenements[3]["taille_octets"] > 0
    # Le dossier de travail (vidéo + audio) est supprimé à la fin du flux.
    assert not faux_telechargement[0].exists()


def test_pipeline_complet_avec_client_openai(client, ffmpeg, faux_telechargement, moteurs_openai):
    evenements = lire_flux(client.post("/analyser", json={"url": URL, "langue": "auto"}))

    assert etapes(evenements)[-4:] == [
        ("transcription", "en_cours"),
        ("transcription", "termine"),
        ("analyse", "en_cours"),
        ("analyse", "termine"),
    ]
    assert evenements[-3]["texte"] == "Bonjour à tous."
    assert "segments" not in evenements[-3]  # l'API d'OpenAI est appelée sans horodatage
    assert evenements[-1]["resultat"]["themes"] == ["accueil"]
    transcription = moteurs_openai.appels[0]
    assert transcription[1] == {"model": "modele-transcription"}  # « auto » : pas de langue imposée
    assert transcription[2] > 0  # l'audio extrait par FFmpeg a bien été envoyé


def test_echec_du_telechargement_arrete_le_flux(client, monkeypatch):
    def echec(url, dossier):
        raise ErreurTelechargement("ERROR: [Instagram] C1a2B3c4D5e: login required")

    monkeypatch.setattr(main, "telecharger_depuis_url", echec)

    evenements = lire_flux(client.post("/analyser", json={"url": URL}))

    assert etapes(evenements) == [("telechargement", "en_cours"), ("telechargement", "erreur")]
    assert "login required" in evenements[-1]["message"]


def test_erreur_de_l_api_openai_renvoyee_dans_le_flux(client, ffmpeg, faux_telechargement, moteurs_openai):
    def quota_depasse(**options):
        raise RuntimeError("Error code: 429 - insufficient_quota")

    moteurs_openai.chat.completions.create = quota_depasse

    evenements = lire_flux(client.post("/analyser", json={"url": URL}))

    assert etapes(evenements)[-2:] == [("analyse", "en_cours"), ("analyse", "erreur")]
    assert "insufficient_quota" in evenements[-1]["message"]
