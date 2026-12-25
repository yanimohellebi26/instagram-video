// Détecteur de parole Silero v5 (MIT, https://github.com/snakers4/silero-vad), en
// WebAssembly. Gemini invente des phrases sur de la musique : sans parole détectée,
// il n'est pas appelé. Le backend local applique la même règle.
import { readFile } from 'node:fs/promises'
import * as ort from 'onnxruntime-web'
import { CADENCE } from '../src/signal.js'

const TRAME = 512
const CONTEXTE = 64
const SEUIL = 0.5
// Même minimum que `PAROLE_MIN_SECONDES` du backend : une attaque musicale passe vite pour une syllabe.
const PAROLE_MIN_S = 1
// Une suite plus courte est ignorée : la musique en produit de loin en loin.
const SUITE_MIN = Math.ceil((0.25 * CADENCE) / TRAME)

ort.env.wasm.numThreads = 1

let session
async function charger() {
  const modele = await readFile(new URL('./_silero_vad_v5.onnx', import.meta.url))
  return ort.InferenceSession.create(modele, { executionProviders: ['wasm'] })
}

/** Passages parlés `[debut_s, fin_s]` d'échantillons mono 16 kHz. */
export async function trouverParole(echantillons) {
  session ??= charger().catch((erreur) => {
    session = undefined // un échec de chargement ne condamne pas l'instance
    throw erreur
  })
  const modele = await session
  const sr = new ort.Tensor('int64', BigInt64Array.of(BigInt(CADENCE)))
  let state = new ort.Tensor('float32', new Float32Array(2 * 128), [2, 1, 128])
  const entree = new Float32Array(CONTEXTE + TRAME)
  const passages = []
  let suite = 0
  const clore = (trame) => {
    if (suite >= SUITE_MIN) passages.push([((trame - suite) * TRAME) / CADENCE, (trame * TRAME) / CADENCE])
    suite = 0
  }
  const nombre = Math.floor(echantillons.length / TRAME)
  for (let n = 0; n < nombre; n++) {
    entree.copyWithin(0, TRAME)
    entree.set(echantillons.subarray(n * TRAME, (n + 1) * TRAME), CONTEXTE)
    const sortie = await modele.run({ input: new ort.Tensor('float32', entree.slice(), [1, entree.length]), state, sr })
    state = sortie.stateN
    if (sortie.output.data[0] > SEUIL) suite++
    else clore(n)
  }
  clore(nombre)
  return passages
}

export const contientParole = (passages) => passages.reduce((s, [a, b]) => s + b - a, 0) >= PAROLE_MIN_S

// Le modèle date à une seconde près, et fait souvent partir la première phrase de 0 s
// même si l'enregistrement commence par un silence.
const TOLERANCE_S = 1

/** Retire les segments que le modèle place loin de toute parole détectée. À appeler avant `recaler`. */
export const garderParles = (segments, passages) =>
  (Array.isArray(segments) ? segments : []).filter((s) =>
    passages.some(([a, b]) => a - TOLERANCE_S < s?.fin_s && b + TOLERANCE_S > s?.debut_s))
