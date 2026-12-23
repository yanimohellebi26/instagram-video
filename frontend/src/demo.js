// Extraits libres de droits, avec le résultat enregistré par `scripts/enregistrer.mjs` :
// ils se consultent sans clé et sans appel au modèle.
import { decouperNdjson } from './pipeline.js'

const VOIX_SIWIS = {
  texte: 'Voix de synthèse Piper « siwis », entraînée sur le corpus SIWIS (CC BY 4.0)',
  lien: 'https://datashare.is.ed.ac.uk/handle/10283/2353',
}
const VOIX_LJSPEECH = {
  texte: 'Voix de synthèse Piper « ljspeech », entraînée sur le corpus LJ Speech (domaine public)',
  lien: 'https://keithito.com/LJ-Speech-Dataset/',
}

export const EXTRAITS = [
  {
    id: 'phare',
    titre: 'La gardienne du phare',
    genre: 'Fiction en français, 24 s',
    sources: [{ texte: 'Texte écrit pour ce projet, personnage inventé (licence MIT)' }, VOIX_SIWIS],
    texteLu:
      "Salut, ici Zélie, gardienne du phare de Brumeval. Ce matin, trois mouettes ont volé ma dernière tartine, alors j'ai décidé de négocier. Première règle : ne jamais montrer le beurre. Deuxième règle : parler doucement, parce qu'une mouette vexée revient toujours avec ses cousines. Résultat : elles m'ont rendu la croûte, et moi, j'ai appris à déjeuner à l'intérieur. Et vous, quel animal dirige votre maison ?",
    remarque:
      'Une erreur de transcription est laissée telle quelle : « ses cousins » pour « ses cousines ».',
  },
  {
    id: 'renard',
    titre: 'The Fox and the Grapes',
    genre: 'Fable en anglais, 18 s',
    sources: [{ texte: 'Ésope, traduction de G. F. Townsend, 1867 (domaine public)' }, VOIX_LJSPEECH],
    texteLu:
      'A famished fox saw some clusters of ripe black grapes hanging from a trellised vine. She resorted to all her tricks to get at them, but wearied herself in vain, for she could not reach them. At last she turned away, hiding her disappointment and saying: The grapes are sour, and not ripe as I thought.',
  },
  {
    id: 'musique',
    titre: 'Arpèges sans parole',
    genre: 'Musique, 14 s',
    sources: [{ texte: 'Sons calculés par un script du projet (licence MIT)' }],
    remarque:
      'Interrogé sur cette musique, le modèle inventait une phrase entière. Un détecteur de parole l’écarte maintenant avant tout appel.',
  },
]

/** Événements enregistrés d'un extrait, dans l'ordre où la fonction les a envoyés. */
export async function chargerEnregistrement(id, signal) {
  const reponse = await fetch(`/demo/${id}.ndjson`, { signal })
  if (!reponse.ok) throw new Error(`Enregistrement introuvable (HTTP ${reponse.status}).`)
  return decouperNdjson(`${await reponse.text()}\n`).evenements
}
