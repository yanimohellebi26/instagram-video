// Taux d'erreur de mots de la version en ligne (Silero, Gemini, calage) sur FLEURS.
//   node frontend/scripts/evaluer.mjs --langue fr [-n 20] [--sortie evaluation/resultats/en-ligne]
//   node frontend/scripts/evaluer.mjs --langue en    (les deux peuvent tourner en même temps)
// Sans -n, toutes les phrases distinctes du corpus de test (environ 350 par langue).
// Un appel à Gemini par phrase, deux si la première demande tarde. La clé vient du .env.
// Les réponses sont écrites au fur et à mesure : une reprise ne refait pas les appels réussis.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { parseArgs } from 'node:util'
import { createGunzip } from 'node:zlib'
import { reglages } from '../api/_gemini.js'
import { transcrireSon } from '../api/_transcription.js'
import { comparer } from '../src/comparer.js'
import { CADENCE, encoderWav, lireWav } from '../src/signal.js'

const REVISION = '70bb2e84b976b7e960aa89f1c648e09c59f894dd'
const FLEURS = `https://huggingface.co/datasets/google/fleurs/resolve/${REVISION}/data`
const LANGUES = { fr: 'fr_fr', en: 'en_us' }
const EN_PARALLELE = 10
// Les défauts corrigés le 25 décembre 2026 ont été trouvés en lisant les 200 premières
// phrases de chaque langue : les suivantes, jamais regardées, sont comptées à part.
const DEJA_LUES = 200

const { values: options } = parseArgs({
  options: {
    langue: { type: 'string' },
    n: { type: 'string', short: 'n', default: '1000' },
    sortie: { type: 'string', default: new URL('../../evaluation/resultats/en-ligne', import.meta.url).pathname },
  },
})
const N = Number(options.n)
if (!LANGUES[options.langue]) throw new Error('--langue fr ou --langue en')
process.loadEnvFile(new URL('../../.env', import.meta.url))
const config = reglages()
if (!config) throw new Error('VERTEX_API_KEY et VERTEX_PROJECT sont nécessaires.')

/** Fichiers d'une archive tar lue en flux : `[nom, contenu]`. */
async function* lireTar(flux) {
  let tampon = Buffer.alloc(0)
  const source = flux[Symbol.asyncIterator]()
  const prendre = async (taille) => {
    const morceaux = [tampon]
    let recu = tampon.length
    while (recu < taille) {
      const { value, done } = await source.next()
      if (done) return null
      morceaux.push(value)
      recu += value.length
    }
    const tout = Buffer.concat(morceaux)
    tampon = tout.subarray(taille)
    return tout.subarray(0, taille)
  }
  for (;;) {
    const entete = await prendre(512)
    if (!entete || entete[0] === 0) return
    const [nom] = entete.toString('utf8', 0, 100).split('\0')
    const taille = parseInt(entete.toString('ascii', 124, 136), 8)
    const contenu = await prendre(Math.ceil(taille / 512) * 512)
    if (!contenu) return
    if (entete[156] === 0 || entete[156] === 48) yield [nom, contenu.subarray(0, taille)]
  }
}

/** Les WAV de FLEURS sont en mono 16 kHz, en entiers ou en flottants ; la fonction attend des entiers. */
function enWav16(octets) {
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.length)
  let format
  for (let p = 12; p + 8 <= octets.length; ) {
    const bloc = octets.toString('latin1', p, p + 4)
    const taille = vue.getUint32(p + 4, true)
    const debut = p + 8
    if (bloc === 'fmt ') {
      format = [vue.getUint16(debut, true), vue.getUint16(debut + 14, true)].join('/')
      const mono16k = vue.getUint16(debut + 2, true) === 1 && vue.getUint32(debut + 4, true) === CADENCE
      if (!mono16k || !['1/16', '3/32'].includes(format)) throw new Error(`WAV inattendu : ${format}`)
    }
    if (bloc === 'data') {
      const pas = format === '3/32' ? 4 : 2
      const nombre = Math.floor(Math.min(taille, octets.length - debut) / pas)
      const x = new Float32Array(nombre)
      for (let i = 0; i < nombre; i++) {
        x[i] = pas === 4 ? vue.getFloat32(debut + i * 4, true) : vue.getInt16(debut + i * 2, true) / 32768
      }
      return new Uint8Array(encoderWav(x))
    }
    p = debut + taille + (taille % 2)
  }
  throw new Error('WAV sans données')
}

/** `N` premières phrases distinctes de l'archive de test, comme dans le script Python. */
async function* phrases(langue) {
  const base = `${FLEURS}/${LANGUES[langue]}`
  const tsv = await (await fetch(`${base}/test.tsv`)).text()
  const textes = new Map()
  for (const ligne of tsv.split('\n').filter(Boolean)) {
    const [phrase, fichier, texte] = ligne.split('\t')
    textes.set(fichier, { phrase, texte })
  }
  const reponse = await fetch(`${base}/audio/test.tar.gz`)
  if (!reponse.ok) throw new Error(`FLEURS : HTTP ${reponse.status}`)
  const vues = new Set()
  for await (const [nom, contenu] of lireTar(Readable.fromWeb(reponse.body).pipe(createGunzip()))) {
    const fichier = nom.split('/').pop()
    const ligne = textes.get(fichier)
    if (!ligne || vues.has(ligne.phrase)) continue
    vues.add(ligne.phrase)
    yield { rang: vues.size, langue, fichier, reference: ligne.texte, wav: enWav16(contenu) }
    if (vues.size === N) return
  }
}

mkdirSync(options.sortie, { recursive: true })
const journal = (langue) => `${options.sortie}/${langue}.jsonl`
const lire = (langue) => {
  if (!existsSync(journal(langue))) return []
  return readFileSync(journal(langue), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
}

let echecs = 0

async function passer({ rang, langue, fichier, reference, wav }) {
  const debut = performance.now()
  const echantillons = lireWav(wav)
  for (let essai = 1; essai <= 3; essai++) {
    try {
      const signal = AbortSignal.timeout(45_000)
      const { texte, langue: detectee } = await transcrireSon({ config, wav, echantillons, langue: null, signal })
      const ligne = {
        rang, langue, fichier, reference, texte, detectee, essai,
        attente_ms: Math.round(performance.now() - debut),
        duree_s: echantillons.length / CADENCE,
      }
      appendFileSync(journal(langue), JSON.stringify(ligne) + '\n')
      return
    } catch (erreur) {
      console.error(`${langue}/${fichier}, essai ${essai} : ${erreur.message}`)
      await new Promise((r) => setTimeout(r, 5000 * essai))
    }
  }
  echecs++
}

const faits = new Set(lire(options.langue).map((l) => l.fichier))
const enCours = new Set()
for await (const extrait of phrases(options.langue)) {
  if (faits.has(extrait.fichier)) continue
  const tache = passer(extrait).finally(() => enCours.delete(tache))
  enCours.add(tache)
  if (enCours.size >= EN_PARALLELE) await Promise.race(enCours)
}
await Promise.all(enCours)
if (echecs) console.error(`${echecs} phrases sans réponse : relancez la même commande.`)

/** Générateur pseudo-aléatoire à graine fixe (mulberry32), pour un intervalle reproductible. */
function creerAlea(graine) {
  return () => {
    graine = (graine + 0x6d2b79f5) | 0
    let t = Math.imul(graine ^ (graine >>> 15), 1 | graine)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Taux d'erreur du corpus et intervalle à 95 % par bootstrap sur les phrases. */
function taux(paires) {
  const alea = creerAlea(1)
  const somme = (liste, k) => liste.reduce((s, p) => s + p[k], 0)
  const rapport = (liste) => somme(liste, 0) / somme(liste, 1)
  const tirages = []
  for (let i = 0; i < 2000; i++) tirages.push(rapport(paires.map(() => paires[Math.floor(alea() * paires.length)])))
  tirages.sort((a, b) => a - b)
  return { valeur: rapport(paires), ic95: [tirages[49], tirages[1949]], erreurs: somme(paires, 0), mots: somme(paires, 1) }
}

const langues = {}
for (const langue of Object.keys(LANGUES)) {
  const siennes = lire(langue).sort((a, b) => a.rang - b.rang)
  if (!siennes.length) continue
  const paires = siennes.map((l) => {
    const { mots, ecarts } = comparer(l.reference, l.texte)
    return [ecarts.length, mots]
  })
  const attentes = siennes.map((l) => l.attente_ms).sort((a, b) => a - b)
  langues[langue] = {
    phrases: siennes.length,
    wer: taux(paires),
    wer_phrases_jamais_lues: siennes.length > DEJA_LUES ? taux(paires.slice(DEJA_LUES)) : null,
    sans_erreur: paires.filter(([erreurs]) => erreurs === 0).length,
    rendues_vides: siennes.filter((l) => !l.texte).length,
    autre_langue_detectee: siennes.filter((l) => l.texte && l.detectee !== langue).length,
    attente_mediane_ms: attentes[Math.floor(attentes.length / 2)],
  }
}
const configuration = {
  date: new Date().toISOString().slice(0, 10),
  modele: config.modele,
  fleurs: REVISION,
  langue: 'détectée par le modèle',
  node: process.version,
}
const resultats = JSON.stringify({ configuration, langues }, null, 2)
writeFileSync(`${options.sortie}/resultats.json`, resultats + '\n')
console.log(resultats)
