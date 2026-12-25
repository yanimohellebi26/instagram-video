// Du son au texte calé : détecteur de parole, Gemini, puis calage sur les pauses.
// Partagé par la fonction en ligne et par `scripts/evaluer.mjs`, qui mesure donc ce qui sert vraiment.
import { caler } from '../src/calage.js'
import { calculerEnveloppe, encoderWav, estMuet, recaler, remonter } from '../src/signal.js'
import { transcrire } from './_gemini.js'
import { contientParole, garderParles, trouverParole } from './_parole.js'

export async function transcrireSon({ config, wav: recu, echantillons: bruts, langue, signal }) {
  // Le navigateur a déjà remonté un son trop faible ; ceci vaut pour les autres appels.
  const echantillons = remonter(bruts)
  const wav = echantillons === bruts ? recu : new Uint8Array(encoderWav(echantillons))
  const enveloppe = calculerEnveloppe(echantillons)
  const passages = estMuet(enveloppe) ? [] : await trouverParole(echantillons)
  const brut = contientParole(passages) ? await transcrire(config, wav, langue, signal) : null
  const segments = brut?.parole ? caler(recaler(garderParles(brut.segments, passages), enveloppe), enveloppe) : []
  return {
    enveloppe,
    segments,
    texte: segments.map((s) => s.texte).join(' '),
    langue: segments.length ? (brut.langue ?? null) : null,
  }
}
