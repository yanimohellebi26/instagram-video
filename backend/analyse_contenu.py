"""Analyse d'une transcription par un modèle de langage (OpenAI, ou Gemini par Vertex AI)."""

import json
import re

CHAMPS_TEXTE = ("resume", "ton", "style_communication", "public_cible")
CHAMPS_LISTE = ("themes", "traits_percus")

PROMPT_SYSTEME = """Tu analyses la transcription d'une courte vidéo de réseau social.
Réponds uniquement par un objet JSON, en français, avec exactement ces clés :
- "resume" : résumé du propos en 2 à 3 phrases ;
- "themes" : liste de 3 à 6 thèmes abordés (mots ou groupes de mots courts) ;
- "ton" : ton général (par exemple informatif, humoristique, militant, promotionnel) ;
- "style_communication" : comment l'orateur s'adresse au public (structure, registre, procédés) ;
- "traits_percus" : liste de 2 à 4 traits qui se dégagent de la façon de parler
  (par exemple enthousiaste, pédagogue, ironique). Décris une impression laissée
  par ce discours, pas la personnalité réelle de la personne ;
- "public_cible" : à qui la vidéo semble s'adresser.
Appuie-toi seulement sur la transcription. Si elle est trop courte ou vide,
dis-le dans "resume" et laisse les listes vides."""


def construire_messages(transcription: str, langue: str | None = None) -> list[dict]:
    """Construit les messages envoyés au modèle."""
    entete = f"Langue parlée dans la vidéo : {langue}.\n" if langue else ""
    return [
        {"role": "system", "content": PROMPT_SYSTEME},
        {"role": "user", "content": f'{entete}Transcription :\n"""\n{transcription}\n"""'},
    ]


def lire_reponse(texte: str) -> dict:
    """Convertit la réponse du modèle en dictionnaire aux clés attendues.

    Tolère un bloc de code Markdown autour du JSON ; les clés manquantes
    prennent une valeur vide, les clés inconnues sont ignorées. Si la réponse
    n'est pas un objet JSON, lève `ValueError`.
    """
    nettoye = texte.strip()
    bloc = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", nettoye, flags=re.DOTALL)
    if bloc:
        nettoye = bloc.group(1)
    try:
        donnees = json.loads(nettoye)
    except json.JSONDecodeError as erreur:
        raise ValueError("Réponse du modèle illisible : JSON attendu.") from erreur
    if not isinstance(donnees, dict):
        raise ValueError("Réponse du modèle illisible : objet JSON attendu.")

    analyse = {}
    for cle in CHAMPS_TEXTE:
        valeur = donnees.get(cle, "")
        analyse[cle] = valeur.strip() if isinstance(valeur, str) else ""
    for cle in CHAMPS_LISTE:
        valeur = donnees.get(cle, [])
        if isinstance(valeur, str):
            valeur = [valeur]
        analyse[cle] = [str(v).strip() for v in valeur if str(v).strip()] if isinstance(valeur, list) else []
    return analyse


def analyser_transcription(transcription: str, client, modele: str, langue: str | None = None, **options) -> dict:
    """Demande au modèle `modele` une analyse structurée de la transcription.

    `options` complète l'appel (par exemple `reasoning_effort` pour Gemini).
    """
    if not transcription.strip():
        return lire_reponse(json.dumps({"resume": "Transcription vide : aucun propos à analyser."}))

    reponse = client.chat.completions.create(
        model=modele,
        messages=construire_messages(transcription, langue),
        response_format={"type": "json_object"},
        **options,
    )
    return lire_reponse(reponse.choices[0].message.content or "")
