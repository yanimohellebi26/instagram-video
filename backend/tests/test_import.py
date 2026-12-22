"""Tests de `POST /analyser-fichier` : import d'un fichier local, sans Instagram."""

import tempfile
from io import BytesIO

import pytest
from outils import etapes, lire_flux

import import_fichier
import main


@pytest.fixture
def travail(tmp_path, monkeypatch):
    """Isole les dossiers de travail, pour vérifier qu'il n'en reste aucun."""
    racine = tmp_path / "travail"
    racine.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(racine))
    return racine


def envoyer(client, contenu, nom="extrait.mp4", **champs):
    return client.post("/analyser-fichier", files={"fichier": (nom, contenu)}, data=champs)


def test_fichier_local_jusqu_a_l_analyse(client, ffmpeg, video_synthetique, moteurs_openai, travail):
    evenements = lire_flux(envoyer(client, video_synthetique.read_bytes(), langue="fr"))

    assert etapes(evenements) == [
        ("import", "termine"),
        ("audio", "en_cours"),
        ("audio", "termine"),
        ("transcription", "en_cours"),
        ("transcription", "termine"),
        ("analyse", "en_cours"),
        ("analyse", "termine"),
    ]
    assert evenements[0]["taille_octets"] == video_synthetique.stat().st_size
    assert len(evenements[-1]["resultat"]) == 6
    assert list(travail.iterdir()) == []


def test_sans_parole_aucun_modele_appele(client, ffmpeg, video_synthetique, moteurs_openai, monkeypatch):
    monkeypatch.setattr(main, "contient_parole", lambda audio: False)

    evenements = lire_flux(envoyer(client, video_synthetique.read_bytes()))

    assert evenements[4]["texte"] == ""
    assert "vide" in evenements[-1]["resultat"]["resume"]
    assert moteurs_openai.appels == []


def test_filtre_de_parole_desactivable(client, ffmpeg, video_synthetique, moteurs_openai, monkeypatch):
    monkeypatch.setattr(main, "contient_parole", lambda audio: False)
    monkeypatch.setenv("FILTRE_PAROLE", "0")

    evenements = lire_flux(envoyer(client, video_synthetique.read_bytes()))

    assert evenements[4]["texte"] == "Bonjour à tous."


@pytest.mark.parametrize("nom", ["notes.txt", "liste.m3u8", "sans-extension"])
def test_type_refuse(client, travail, nom):
    reponse = envoyer(client, b"contenu", nom=nom)
    assert reponse.status_code == 415
    assert "Type de fichier refusé" in reponse.json()["detail"]
    assert list(travail.iterdir()) == []


def test_fichier_vide_refuse(client, travail):
    assert envoyer(client, b"").status_code == 415
    assert list(travail.iterdir()) == []


def test_langue_invalide_refusee(client):
    assert envoyer(client, b"x", langue="français").status_code == 422


def test_taille_maximale(client, travail, monkeypatch):
    monkeypatch.setattr(import_fichier, "TAILLE_MAX_OCTETS", 10)
    reponse = envoyer(client, b"0123456789+")
    assert reponse.status_code == 413
    assert "trop gros" in reponse.json()["detail"]
    assert list(travail.iterdir()) == []


def test_taille_annoncee_refusee_avec_en_tetes_cors(client, monkeypatch):
    monkeypatch.setattr(import_fichier, "TAILLE_MAX_OCTETS", -main.MARGE_FORMULAIRE)
    reponse = client.post(
        "/analyser-fichier",
        files={"fichier": ("a.mp4", b"x")},
        headers={"Origin": "http://localhost:5173"},
    )
    assert reponse.status_code == 413
    # Sans cet en-tête, le navigateur remplacerait le message par une erreur réseau.
    assert reponse.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_media_illisible_signale_et_dossier_supprime(client, ffmpeg, travail):
    evenements = lire_flux(envoyer(client, b"pas une video"))
    assert etapes(evenements)[-1] == ("audio", "erreur")
    assert list(travail.iterdir()) == []


def test_nom_du_client_jamais_utilise_comme_chemin(tmp_path):
    chemin = import_fichier.enregistrer_fichier(BytesIO(b"x"), "../../ailleurs/video.MP4", tmp_path)
    assert chemin == tmp_path / "source.mp4"
