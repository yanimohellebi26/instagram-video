"""Choix des moteurs de transcription et d'analyse, d'après l'environnement.

- `MOTEUR_TRANSCRIPTION` : `local` (faster-whisper sur CPU), `openai`, ou `auto`
  (OpenAI si une clé est présente, sinon local) ;
- `MOTEUR_ANALYSE` : `openai`, `gemini` (Vertex AI), ou `auto` (la première clé
  présente dans cet ordre ; sans clé, l'analyse est ignorée).
"""

import os
from dataclasses import dataclass, field

MODELE_TRANSCRIPTION_OPENAI = "whisper-1"
MODELE_TRANSCRIPTION_LOCAL = "small"
MODELE_ANALYSE_OPENAI = "gpt-4o-mini"
MODELE_ANALYSE_GEMINI = "gemini-3.5-flash"


class ErreurConfiguration(RuntimeError):
    """Moteur inconnu, ou clé absente pour le moteur demandé."""


@dataclass
class Moteur:
    nom: str
    modele: str
    client: object = None
    options: dict = field(default_factory=dict)


def lire(variable: str, defaut: str = "") -> str:
    """Valeur de la variable, ou `defaut` si elle est absente ou vide."""
    return os.getenv(variable, "").strip() or defaut


def choix(variable: str, valeurs: tuple[str, ...]) -> str:
    valeur = lire(variable, "auto").lower()
    if valeur not in ("auto", *valeurs):
        raise ErreurConfiguration(f"{variable} : « {valeur} » inconnu (auto, {', '.join(valeurs)}).")
    return valeur


def client_openai():
    cle = lire("OPENAI_API_KEY")
    if not cle:
        raise ErreurConfiguration("OPENAI_API_KEY absente.")
    from openai import OpenAI

    return OpenAI(api_key=cle)


def client_gemini():
    """Client OpenAI dirigé vers le point d'accès compatible de Vertex AI.

    La clé passe dans l'en-tête `x-goog-api-key` ; `api_key` est exigé par le
    SDK mais ignoré par Vertex.
    """
    cle, projet = lire("VERTEX_API_KEY"), lire("VERTEX_PROJECT")
    if not cle or not projet:
        raise ErreurConfiguration("VERTEX_API_KEY ou VERTEX_PROJECT absente.")
    from openai import OpenAI

    region = lire("VERTEX_LOCATION", "global")
    hote = "aiplatform.googleapis.com" if region == "global" else f"{region}-aiplatform.googleapis.com"
    return OpenAI(
        base_url=f"https://{hote}/v1/projects/{projet}/locations/{region}/endpoints/openapi",
        api_key="non-utilisee",
        default_headers={"x-goog-api-key": cle},
    )


def nom_moteur_transcription() -> str:
    nom = choix("MOTEUR_TRANSCRIPTION", ("local", "openai"))
    if nom == "auto":
        return "openai" if lire("OPENAI_API_KEY") else "local"
    return nom


def nom_moteur_analyse() -> str | None:
    nom = choix("MOTEUR_ANALYSE", ("openai", "gemini"))
    if nom != "auto":
        return nom
    if lire("OPENAI_API_KEY"):
        return "openai"
    if lire("VERTEX_API_KEY") and lire("VERTEX_PROJECT"):
        return "gemini"
    return None


def moteur_transcription() -> Moteur:
    if nom_moteur_transcription() == "openai":
        modele = lire("OPENAI_TRANSCRIPTION_MODEL", MODELE_TRANSCRIPTION_OPENAI)
        return Moteur("openai", modele, client_openai())
    return Moteur("local", lire("WHISPER_LOCAL_MODEL", MODELE_TRANSCRIPTION_LOCAL))


def moteur_analyse() -> Moteur | None:
    """Moteur d'analyse, ou `None` si aucune clé n'est configurée."""
    nom = nom_moteur_analyse()
    if nom == "openai":
        return Moteur("openai", lire("OPENAI_ANALYSIS_MODEL", MODELE_ANALYSE_OPENAI), client_openai())
    if nom == "gemini":
        # Sans effort minimal, la réflexion consomme le budget de jetons et la réponse est coupée.
        modele = "google/" + lire("GEMINI_MODEL", MODELE_ANALYSE_GEMINI).removeprefix("google/")
        return Moteur("gemini", modele, client_gemini(), {"reasoning_effort": "minimal"})
    return None
