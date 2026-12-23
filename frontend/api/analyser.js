// Fonction Vercel de la démo en ligne. Reçoit un WAV mono 16 kHz de 2 minutes au
// plus, préparé par le navigateur, et répond en NDJSON avec les mêmes étapes que le
// backend local. Rien n'est stocké ni journalisé.
import { caler } from '../src/calage.js'
import { CADENCE, DUREE_MAX_S, ErreurWav, calculerEnveloppe, estMuet, lireWav, mesurer, recaler } from '../src/signal.js'
import { ErreurModele, analyser, reglages, transcrire } from './_gemini.js'
import { LimiteAtteinte, creerLimiteur } from './_limites.js'
import { contientParole, garderParles, trouverParole } from './_parole.js'

const TAILLE_MAX = 44 + (DUREE_MAX_S + 1) * CADENCE * 2
const DELAI_MS = 45_000

export const PAR_HEURE = 6
const PAR_JOUR = 150
const compter = creerLimiteur({ parHeure: PAR_HEURE, parJour: PAR_JOUR })

const refuser = (status, detail, headers = {}) =>
  Response.json({ detail }, { status, headers: { 'Cache-Control': 'no-store', ...headers } })

/** Dit à la page si l'analyse en direct est possible, sans appeler le modèle. */
export function GET() {
  return Response.json({ en_direct: reglages() !== null }, { headers: { 'Cache-Control': 'no-store' } })
}

/** Lit le corps en s'arrêtant dès qu'il dépasse la taille permise. */
async function lireCorps(requete) {
  const morceaux = []
  let taille = 0
  for await (const morceau of requete.body ?? []) {
    taille += morceau.byteLength
    if (taille > TAILLE_MAX) return null
    morceaux.push(morceau)
  }
  return new Uint8Array(Buffer.concat(morceaux))
}

export async function POST(requete) {
  const config = reglages()
  if (!config) return refuser(503, 'L’analyse en direct n’est pas disponible. Les extraits enregistrés restent consultables.')

  if (requete.headers.get('content-type')?.split(';')[0] !== 'audio/wav') return refuser(415, 'Son au format WAV attendu.')
  const langue = new URL(requete.url, 'http://local').searchParams.get('langue') ?? 'auto'
  if (langue !== 'auto' && !/^[a-z]{2}$/.test(langue)) return refuser(422, 'Code de langue inconnu.')
  const tropLong = () => refuser(413, 'La démo accepte 2 minutes de son au plus.')
  if (Number(requete.headers.get('content-length')) > TAILLE_MAX) return tropLong()

  const wav = await lireCorps(requete)
  if (!wav) return tropLong()
  let echantillons
  try {
    echantillons = lireWav(wav)
  } catch (erreur) {
    if (erreur instanceof ErreurWav) return refuser(415, erreur.message)
    throw erreur
  }

  // Vercel remplit cet en-tête lui-même : le visiteur ne peut pas en choisir la valeur.
  const visiteur = requete.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'inconnu'
  try {
    compter(visiteur)
  } catch (erreur) {
    if (erreur instanceof LimiteAtteinte) return refuser(429, erreur.message, { 'Retry-After': String(erreur.attenteS) })
    throw erreur
  }

  const arret = new AbortController()
  const signal = AbortSignal.any([arret.signal, AbortSignal.timeout(DELAI_MS)])
  const encodeur = new TextEncoder()
  const flux = new ReadableStream({
    async start(controleur) {
      const envoyer = (etape, statut, donnees = {}) => {
        if (!arret.signal.aborted) controleur.enqueue(encodeur.encode(`${JSON.stringify({ etape, statut, ...donnees })}\n`))
      }
      await derouler({ config, wav, echantillons, langue: langue === 'auto' ? null : langue, signal, envoyer })
      if (!arret.signal.aborted) controleur.close()
    },
    cancel: () => arret.abort(),
  })
  return new Response(flux, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

async function derouler({ config, wav, echantillons, langue, signal, envoyer }) {
  let etape = 'transcription'
  try {
    const enveloppe = calculerEnveloppe(echantillons)
    envoyer(etape, 'en_cours', { moteur: 'gemini', modele: config.modele })
    const passages = estMuet(enveloppe) ? [] : await trouverParole(echantillons)
    const brut = contientParole(passages) ? await transcrire(config, wav, langue, signal) : null
    const segments = brut?.parole ? caler(garderParles(recaler(brut.segments, enveloppe), passages), enveloppe) : []
    const texte = segments.map((s) => s.texte).join(' ')
    envoyer(etape, 'termine', { texte, langue: segments.length ? (brut.langue ?? null) : null, segments })

    etape = 'analyse'
    if (!segments.length) {
      envoyer(etape, 'ignoree', { message: 'Aucune parole détectée : rien à analyser.' })
      return
    }
    envoyer(etape, 'en_cours', { moteur: 'gemini', modele: config.modele })
    const resultat = await analyser(config, segments, signal)
    envoyer(etape, 'termine', { resultat: { ...resultat, mesures: mesurer(segments, enveloppe) } })
  } catch (erreur) {
    const connue = erreur instanceof ErreurModele
    envoyer(etape, 'erreur', { message: connue ? erreur.message : 'Erreur inattendue pendant l’analyse.' })
  }
}
