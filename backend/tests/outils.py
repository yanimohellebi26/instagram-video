"""Lecture du flux NDJSON, partagée par les tests de l'API."""

import json


def lire_flux(reponse):
    assert reponse.status_code == 200
    assert reponse.headers["content-type"].startswith("application/x-ndjson")
    return [json.loads(ligne) for ligne in reponse.text.splitlines() if ligne.strip()]


def etapes(evenements):
    return [(e["etape"], e["statut"]) for e in evenements]
