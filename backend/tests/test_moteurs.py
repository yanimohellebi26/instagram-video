import pytest

import moteurs
from moteurs import ErreurConfiguration, moteur_analyse, moteur_transcription


@pytest.fixture(autouse=True)
def isole(environnement_vide):
    """Aucune variable du `.env` local dans ces tests."""


def test_sans_cle_transcription_locale_sans_analyse():
    moteur = moteur_transcription()
    assert (moteur.nom, moteur.modele) == ("local", "small")
    assert moteur_analyse() is None


def test_cle_openai_prioritaire_en_auto(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "cle-de-test")
    monkeypatch.setenv("VERTEX_API_KEY", "cle-vertex")
    monkeypatch.setenv("VERTEX_PROJECT", "projet")
    assert moteur_transcription().nom == "openai"
    assert moteur_analyse().nom == "openai"


def test_moteur_local_impose_malgre_la_cle(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "cle-de-test")
    monkeypatch.setenv("MOTEUR_TRANSCRIPTION", "local")
    monkeypatch.setenv("WHISPER_LOCAL_MODEL", "base")
    moteur = moteur_transcription()
    assert (moteur.nom, moteur.modele) == ("local", "base")


def test_gemini_cle_dans_l_en_tete_et_effort_minimal(monkeypatch):
    monkeypatch.setenv("VERTEX_API_KEY", "cle-vertex")
    monkeypatch.setenv("VERTEX_PROJECT", "projet")
    moteur = moteur_analyse()
    assert moteur.nom == "gemini"
    assert moteur.modele == "google/gemini-3.5-flash"
    assert moteur.options == {"reasoning_effort": "minimal"}
    assert moteur.client.default_headers["x-goog-api-key"] == "cle-vertex"
    assert moteur.client.api_key != "cle-vertex"
    assert "/projects/projet/locations/global/endpoints/openapi" in str(moteur.client.base_url)


@pytest.mark.parametrize("variable", ["MOTEUR_TRANSCRIPTION", "MOTEUR_ANALYSE"])
def test_moteur_sans_cle_ou_inconnu(monkeypatch, variable):
    fabrique = getattr(moteurs, variable.lower())
    monkeypatch.setenv(variable, "openai")
    with pytest.raises(ErreurConfiguration, match="absente"):
        fabrique()
    monkeypatch.setenv(variable, "inexistant")
    with pytest.raises(ErreurConfiguration, match="inconnu"):
        fabrique()
