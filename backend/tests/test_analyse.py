import pytest

from analyse_contenu import analyser_transcription, construire_messages, lire_reponse

ANALYSE_COMPLETE = {
    "resume": "Une recette de crêpes.",
    "themes": ["cuisine", "dessert"],
    "ton": "pédagogique",
    "style_communication": "étapes numérotées",
    "traits_percus": ["patient"],
    "public_cible": "débutants",
}


def test_lecture_json_simple():
    assert lire_reponse('{"resume": " Court. ", "themes": ["a", " b "]}') == {
        "resume": "Court.",
        "ton": "",
        "style_communication": "",
        "public_cible": "",
        "themes": ["a", "b"],
        "traits_percus": [],
    }


def test_lecture_json_dans_un_bloc_markdown():
    texte = '```json\n{"ton": "ironique", "traits_percus": "moqueur"}\n```'
    analyse = lire_reponse(texte)
    assert analyse["ton"] == "ironique"
    assert analyse["traits_percus"] == ["moqueur"]


def test_lecture_ignore_cles_inconnues_et_types_inattendus():
    analyse = lire_reponse('{"resume": 42, "themes": {"x": 1}, "diagnostic": "à ignorer"}')
    assert analyse["resume"] == ""
    assert analyse["themes"] == []
    assert "diagnostic" not in analyse


@pytest.mark.parametrize("texte", ["", "pas du JSON", "[1, 2]", '"texte"'])
def test_lecture_refuse_une_reponse_illisible(texte):
    with pytest.raises(ValueError, match="illisible"):
        lire_reponse(texte)


def test_messages_contiennent_transcription_et_langue():
    systeme, utilisateur = construire_messages("Bonjour à tous", "fr")
    assert systeme["role"] == "system" and "JSON" in systeme["content"]
    assert utilisateur["role"] == "user"
    assert "Bonjour à tous" in utilisateur["content"]
    assert "Langue parlée dans la vidéo : fr" in utilisateur["content"]


def test_analyse_appelle_le_modele_en_mode_json(faux_client):
    faux_client.analyse = ANALYSE_COMPLETE

    analyse = analyser_transcription("Mélangez la farine et les œufs.", faux_client, "gpt-4o-mini", "fr")

    assert analyse == ANALYSE_COMPLETE
    nom, options = faux_client.appels[0]
    assert nom == "chat"
    assert options["model"] == "gpt-4o-mini"
    assert options["response_format"] == {"type": "json_object"}
    assert "Mélangez la farine" in options["messages"][-1]["content"]


def test_transcription_vide_sans_appel_au_modele(faux_client):
    analyse = analyser_transcription("   ", faux_client, "gpt-4o-mini")

    assert faux_client.appels == []
    assert "vide" in analyse["resume"]
    assert analyse["themes"] == []
