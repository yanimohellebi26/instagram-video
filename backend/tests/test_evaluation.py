"""Calculs du script d'évaluation (aucun corpus ni modèle téléchargé)."""

import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.append(str(Path(__file__).resolve().parents[2] / "evaluation"))

import evaluer_transcription as ev


def test_normalisation():
    assert ev.normaliser("L’été, déjà : 3 MOUETTES !") == ["l", "été", "déjà", "3", "mouettes"]


@pytest.mark.parametrize(
    "reference, hypothese, attendu",
    [("a b c", "a b c", 0), ("a b c", "a x c", 1), ("a b c", "a c", 1), ("a", "a b c", 2), ("a b", "", 2)],
)
def test_distance_en_mots(reference, hypothese, attendu):
    assert ev.erreurs(reference.split(), hypothese.split()) == attendu


def test_wer_pondere_par_le_nombre_de_mots():
    mesure = ev.wer_et_intervalle([(1, 1), (0, 9)])
    assert mesure["valeur"] == pytest.approx(0.1)
    assert mesure["ic95"][0] <= 0.1 <= mesure["ic95"][1]


def test_intervalle_de_wilson():
    mesure = ev.proportion(0, 200)
    assert mesure["valeur"] == 0
    assert mesure["ic95"] == pytest.approx([0, 0.0188], abs=1e-3)


def test_melange_au_rapport_demande():
    t = np.arange(16000) / 16000
    parole, musique = 0.1 * np.sin(2 * np.pi * 200 * t), 0.5 * np.sin(2 * np.pi * 400 * t)
    ajout = ev.melanger(parole, musique, 5) - parole
    assert 10 * np.log10(np.mean(parole**2) / np.mean(ajout**2)) == pytest.approx(5, abs=0.01)


def test_musan_ne_garde_que_les_musiques_sans_voix(tmp_path):
    musique, bruit = tmp_path / "music" / "fma", tmp_path / "noise" / "free-sound"
    musique.mkdir(parents=True)
    bruit.mkdir(parents=True)
    for nom in ("m-0", "m-1"):
        (musique / f"{nom}.wav").touch()
    (bruit / "b-0.wav").touch()
    (musique / "ANNOTATIONS").write_text("m-0 jazz N artiste\nm-1 rock Y artiste\n")
    musiques, bruits = ev.fichiers_musan(tmp_path)
    assert [m.name for m in musiques] == ["m-0.wav"]
    assert [b.name for b in bruits] == ["b-0.wav"]
