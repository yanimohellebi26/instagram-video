// Lecture d'un fichier et du micro dans le navigateur. La vidéo n'est jamais envoyée :
// seul son audio, converti ici en WAV mono 16 kHz, part vers la fonction en ligne.
import { CADENCE, DUREE_MAX_S, PAS_PAR_SECONDE, calculerEnveloppe, encoderWav, melanger, remonter } from './signal.js'

const TAILLE_MAX = 200 * 1024 * 1024

export class ErreurSon extends Error {}

/** Décode un fichier vidéo ou audio ; `decodeAudioData` rééchantillonne à la cadence du contexte. */
export async function decoder(fichier) {
  if (fichier.size > TAILLE_MAX) throw new ErreurSon('Ce fichier dépasse 200 Mo. Choisissez un extrait plus court.')
  const contexte = new OfflineAudioContext(1, 1, CADENCE)
  let tampon
  try {
    tampon = await contexte.decodeAudioData(await fichier.arrayBuffer())
  } catch {
    throw new ErreurSon(
      'Le navigateur ne trouve pas de son lisible dans ce fichier. Essayez un MP4, un MP3, un M4A ou un WAV.',
    )
  }
  const canaux = Array.from({ length: tampon.numberOfChannels }, (_, i) => tampon.getChannelData(i))
  return melanger(canaux)
}

/** Son prêt à jouer, à dessiner et à envoyer. */
export function preparer(brut) {
  const echantillons = remonter(brut)
  const wav = encoderWav(echantillons)
  return {
    wav,
    url: URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })),
    enveloppe: calculerEnveloppe(echantillons),
    duree: echantillons.length / CADENCE,
  }
}

const REFUS_MICRO = {
  NotAllowedError: 'Le micro est bloqué. Autorisez-le dans la barre d’adresse du navigateur, ou choisissez un fichier.',
  NotFoundError: 'Aucun micro trouvé. Branchez-en un, ou choisissez un fichier.',
}

/**
 * Enregistre le micro, 2 minutes au plus. `direct` est rempli au fil de l'eau pour
 * dessiner l'onde. Renvoie `arreter()` (rend l'enregistrement) et `annuler()`.
 */
export async function enregistrerMicro(direct, surFin) {
  let flux
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError')
    flux = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (erreur) {
    throw new ErreurSon(REFUS_MICRO[erreur.name] ?? 'Le micro ne répond pas. Choisissez plutôt un fichier.')
  }

  const contexte = new AudioContext()
  const analyseur = contexte.createAnalyser()
  analyseur.fftSize = 1024
  contexte.createMediaStreamSource(flux).connect(analyseur)
  const tranche = new Float32Array(analyseur.fftSize)

  const morceaux = []
  const enregistreur = new MediaRecorder(flux)
  enregistreur.ondataavailable = (e) => morceaux.push(e.data)
  const termine = new Promise((resoudre) => (enregistreur.onstop = resoudre))

  direct.enveloppe = new Float32Array(DUREE_MAX_S * PAS_PAR_SECONDE)
  direct.temps = 0
  const debut = performance.now()
  let dernier = 0
  const mesure = setInterval(() => {
    direct.temps = Math.min(DUREE_MAX_S, (performance.now() - debut) / 1000)
    analyseur.getFloatTimeDomainData(tranche)
    const niveau = tranche.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    const ici = Math.floor(direct.temps * PAS_PAR_SECONDE)
    direct.enveloppe.fill(niveau, dernier, ici)
    dernier = ici
    if (direct.temps >= DUREE_MAX_S) surFin()
  }, 1000 / PAS_PAR_SECONDE)
  enregistreur.start()

  const liberer = () => {
    clearInterval(mesure)
    flux.getTracks().forEach((piste) => piste.stop())
    contexte.close()
  }
  return {
    async arreter() {
      if (enregistreur.state !== 'inactive') enregistreur.stop()
      await termine
      liberer()
      return new Blob(morceaux, { type: enregistreur.mimeType })
    },
    annuler() {
      if (enregistreur.state !== 'inactive') enregistreur.stop()
      liberer()
    },
  }
}
