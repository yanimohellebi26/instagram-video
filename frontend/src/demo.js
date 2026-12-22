// Mode relecture : rejoue le flux NDJSON enregistré par `demo/enregistrer.py`,
// au rythme de l'exécution d'origine, sans backend ni clé.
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
    genre: 'Fiction · français · 24 s',
    sources: [{ texte: 'Texte écrit pour ce projet, personnage inventé (licence MIT)' }, VOIX_SIWIS],
    texteLu:
      "Salut, ici Zélie, gardienne du phare de Brumeval. Ce matin, trois mouettes ont volé ma dernière tartine, alors j'ai décidé de négocier. Première règle : ne jamais montrer le beurre. Deuxième règle : parler doucement, parce qu'une mouette vexée revient toujours avec ses cousines. Résultat : elles m'ont rendu la croûte, et moi, j'ai appris à déjeuner à l'intérieur. Et vous, quel animal dirige votre maison ?",
    remarque:
      'Deux erreurs de transcription sont laissées telles quelles : « trois mois t’ont volé » pour « trois mouettes ont volé », et « une moite vexée » pour « une mouette vexée ».',
  },
  {
    id: 'renard',
    titre: 'The Fox and the Grapes',
    genre: 'Fable · anglais · 18 s',
    sources: [{ texte: 'Ésope, traduction de G. F. Townsend, 1867 (domaine public)' }, VOIX_LJSPEECH],
    texteLu:
      'A famished fox saw some clusters of ripe black grapes hanging from a trellised vine. She resorted to all her tricks to get at them, but wearied herself in vain, for she could not reach them. At last she turned away, hiding her disappointment and saying: The grapes are sour, and not ripe as I thought.',
  },
  {
    id: 'musique',
    titre: 'Arpèges sans parole',
    genre: 'Musique · 14 s',
    sources: [{ texte: 'Sons calculés par un script du projet (licence MIT)' }],
    remarque:
      'Sans filtre, Whisper inventait le mot « You » sur cette musique. Le filtre de parole évite aussi l’appel au modèle d’analyse.',
  },
]

function attendre(ms, signal) {
  return new Promise((resoudre, rejeter) => {
    const annuler = () => {
      clearTimeout(minuteur)
      rejeter(new DOMException('Relecture interrompue', 'AbortError'))
    }
    const minuteur = setTimeout(() => {
      signal?.removeEventListener('abort', annuler)
      resoudre()
    }, ms)
    if (signal?.aborted) annuler()
    else signal?.addEventListener('abort', annuler, { once: true })
  })
}

// Appelle `surEvenement` pour chaque ligne de `texte`, à l'instant `t_ms` enregistré.
export async function rejouer(texte, { surEvenement, signal }) {
  let instant = 0
  for (const { t_ms: t, ...evenement } of decouperNdjson(`${texte}\n`).evenements) {
    await attendre(t - instant, signal)
    instant = t
    surEvenement(evenement)
  }
}

export async function rejouerExtrait(id, options) {
  const reponse = await fetch(`/demo/${id}.ndjson`, { signal: options.signal })
  if (!reponse.ok) throw new Error(`Enregistrement introuvable (HTTP ${reponse.status})`)
  await rejouer(await reponse.text(), options)
}
