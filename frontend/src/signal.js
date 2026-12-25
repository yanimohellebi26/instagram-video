// Calculs sur le son et sur le calage du texte, sans dépendance au navigateur :
// l'interface et la fonction `api/analyser.js` s'en servent toutes les deux.

export const CADENCE = 16000
export const DUREE_MAX_S = 120
// Points d'enveloppe par seconde : 20 ms chacun, assez fin pour situer un mot.
export const PAS_PAR_SECONDE = 50

// En dessous, on considère qu'il n'y a que du silence ou du souffle (environ -40 dB).
const SEUIL_SILENCE = 0.01
const SON_MIN_S = 0.5
const EN_TETE_WAV = 44

export class ErreurWav extends Error {}

function ecrireTexte(vue, position, texte) {
  for (let i = 0; i < texte.length; i++) vue.setUint8(position + i, texte.charCodeAt(i))
}

/** Échantillons mono 16 kHz (-1 à 1) vers un fichier WAV PCM 16 bits. */
export function encoderWav(echantillons) {
  const tampon = new ArrayBuffer(EN_TETE_WAV + echantillons.length * 2)
  const vue = new DataView(tampon)
  ecrireTexte(vue, 0, 'RIFF')
  vue.setUint32(4, tampon.byteLength - 8, true)
  ecrireTexte(vue, 8, 'WAVEfmt ')
  vue.setUint32(16, 16, true)
  vue.setUint16(20, 1, true) // PCM
  vue.setUint16(22, 1, true) // mono
  vue.setUint32(24, CADENCE, true)
  vue.setUint32(28, CADENCE * 2, true)
  vue.setUint16(32, 2, true)
  vue.setUint16(34, 16, true)
  ecrireTexte(vue, 36, 'data')
  vue.setUint32(40, echantillons.length * 2, true)
  for (let i = 0; i < echantillons.length; i++) {
    const valeur = Math.max(-1, Math.min(1, echantillons[i]))
    vue.setInt16(EN_TETE_WAV + i * 2, Math.round(valeur * 32767), true)
  }
  return tampon
}

/** Relit un WAV mono 16 bits à 16 kHz ; lève `ErreurWav` pour tout autre contenu. */
export function lireWav(octets) {
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength)
  const nom = (position) => String.fromCharCode(...octets.subarray(position, position + 4))
  if (octets.byteLength < EN_TETE_WAV || nom(0) !== 'RIFF' || nom(8) !== 'WAVE') {
    throw new ErreurWav('Fichier WAV attendu.')
  }
  let format = false
  let position = 12
  while (position + 8 <= octets.byteLength) {
    const bloc = nom(position)
    const taille = vue.getUint32(position + 4, true)
    const debut = position + 8
    if (bloc === 'fmt ' && debut + 16 <= octets.byteLength) {
      format =
        vue.getUint16(debut, true) === 1 &&
        vue.getUint16(debut + 2, true) === 1 &&
        vue.getUint32(debut + 4, true) === CADENCE &&
        vue.getUint16(debut + 14, true) === 16
      if (!format) throw new ErreurWav('WAV mono 16 bits à 16 kHz attendu.')
    } else if (bloc === 'data') {
      if (!format) break
      // La taille annoncée ne fait pas foi : seuls les octets reçus comptent.
      const nombre = Math.floor(Math.min(taille, octets.byteLength - debut) / 2)
      if (nombre === 0) break
      const echantillons = new Float32Array(nombre)
      for (let i = 0; i < nombre; i++) echantillons[i] = vue.getInt16(debut + i * 2, true) / 32768
      return echantillons
    }
    position = debut + taille + (taille % 2)
  }
  throw new ErreurWav('Fichier WAV vide ou abîmé.')
}

/** Moyenne des canaux. */
export function melanger(canaux) {
  if (canaux.length === 1) return canaux[0]
  return canaux[0].map((_, i) => canaux.reduce((somme, canal) => somme + canal[i], 0) / canaux.length)
}

/** Amplitude maximale (0 à 1) de chaque tranche de 20 ms. */
export function calculerEnveloppe(echantillons, cadence = CADENCE) {
  const tranche = cadence / PAS_PAR_SECONDE
  const enveloppe = new Float32Array(Math.ceil(echantillons.length / tranche))
  for (let i = 0; i < echantillons.length; i++) {
    const n = Math.floor(i / tranche)
    enveloppe[n] = Math.max(enveloppe[n], Math.abs(echantillons[i]))
  }
  return enveloppe
}

const NIVEAU_FAIBLE = 0.1
const NIVEAU_VISE = 0.5
const PLANCHER = 0.001 // -60 dB : en dessous, plus rien à amplifier

/**
 * Remonte le niveau d'un son enregistré trop bas, sans quoi une voix faible passerait
 * pour du silence. Le niveau se lit sur les 2 % de tranches les plus fortes, pour qu'un
 * choc isolé ne compte pas. Un son de niveau normal est rendu tel quel.
 */
export function remonter(echantillons) {
  const triees = calculerEnveloppe(echantillons).sort()
  const niveau = triees[Math.floor(triees.length * 0.98)] ?? 0
  if (niveau < PLANCHER || niveau >= NIVEAU_FAIBLE) return echantillons
  return echantillons.map((v) => Math.max(-1, Math.min(1, (v * NIVEAU_VISE) / niveau)))
}

/** Vrai si l'extrait contient moins d'une demi-seconde de son audible. */
export function estMuet(enveloppe) {
  return enveloppe.filter((a) => a > SEUIL_SILENCE).length < SON_MIN_S * PAS_PAR_SECONDE
}

/** Pour chaque tranche, vrai si le son dépasse nettement le fond de l'extrait. */
export function tranchesSonores(enveloppe) {
  const triees = Float32Array.from(enveloppe).sort()
  const fort = triees[Math.floor(triees.length * 0.95)] ?? 0
  const seuil = Math.max(SEUIL_SILENCE, fort * 0.08)
  return Array.from(enveloppe, (a) => a > seuil)
}

const RECALAGE_MAX = 0.5 * PAS_PAR_SECONDE
const RECHERCHE_PAUSE = 0.7 * PAS_PAR_SECONDE
const PAUSE_MIN = 0.12 * PAS_PAR_SECONDE

/** Plus longue pause `[début, fin[` proche de la tranche `centre`, entre `min` et `max`. */
function pauseProche(sonore, centre, min, max) {
  let meilleure = null
  let suite = 0
  const de = Math.max(min, Math.round(centre - RECHERCHE_PAUSE))
  const a = Math.min(max, Math.round(centre + RECHERCHE_PAUSE))
  for (let i = de; i <= a; i++) {
    if (i < a && !sonore[i]) suite++
    else {
      if (suite >= PAUSE_MIN && suite > (meilleure ? meilleure[1] - meilleure[0] : 0)) meilleure = [i - suite, i]
      suite = 0
    }
  }
  return meilleure
}

/**
 * Nettoie les segments rendus par le modèle et recale leurs bornes sur le son.
 * Le modèle date à quelques dixièmes près : la limite entre deux phrases rejoint la
 * pause la plus nette du voisinage, et une borne tombée dans un silence rejoint la
 * voix la plus proche. Les segments restent dans l'ordre et ne se chevauchent pas.
 */
export function recaler(segments, enveloppe) {
  const sonore = tranchesSonores(enveloppe)
  const duree = enveloppe.length / PAS_PAR_SECONDE
  const propres = (Array.isArray(segments) ? segments : [])
    .map((s) => ({ debut: Number(s?.debut_s), fin: Number(s?.fin_s), texte: String(s?.texte ?? '').trim() }))
    .filter((s) => s.texte && Number.isFinite(s.debut) && Number.isFinite(s.fin) && s.debut < duree)
    .sort((a, b) => a.debut - b.debut)

  for (let n = 1; n < propres.length; n++) {
    const [avant, apres] = [propres[n - 1], propres[n]]
    if (Math.abs(apres.debut - avant.fin) > 0.6) continue
    const marge = 0.2 * PAS_PAR_SECONDE // une phrase garde au moins un peu de durée
    const pause = pauseProche(
      sonore,
      apres.debut * PAS_PAR_SECONDE,
      Math.ceil(avant.debut * PAS_PAR_SECONDE + marge),
      Math.floor(Math.min(apres.fin, duree) * PAS_PAR_SECONDE - marge),
    )
    if (pause) {
      avant.fin = pause[0] / PAS_PAR_SECONDE
      apres.debut = pause[1] / PAS_PAR_SECONDE
    }
  }

  let precedent = 0
  return propres.flatMap(({ debut, fin, texte }) => {
    let i = Math.round(Math.max(debut, precedent) * PAS_PAR_SECONDE)
    let j = Math.round(Math.min(fin, duree) * PAS_PAR_SECONDE)
    for (let pas = 0; pas < RECALAGE_MAX && i < j - 1 && !sonore[i]; pas++) i++
    for (let pas = 0; pas < RECALAGE_MAX && j > i + 1 && !sonore[j - 1]; pas++) j--
    if (j <= i) return []
    precedent = j / PAS_PAR_SECONDE
    return [{ debut_s: i / PAS_PAR_SECONDE, fin_s: precedent, texte }]
  })
}

/**
 * Place les mots d'un segment sur le son. Les horodatages portent sur la phrase :
 * à l'intérieur, chaque mot reçoit une part du temps sonore proportionnelle à sa
 * longueur, et les silences sont sautés. C'est une estimation.
 */
export function placerMots({ debut_s: debut, fin_s: fin, texte, mots }, enveloppe) {
  if (mots?.length) return mots
  const liste = texte.split(/\s+/).filter(Boolean)
  // Une ponctuation isolée (« ? », « : ») reste collée au mot qui la précède.
  const groupes = liste.reduce((acc, mot) => {
    if (acc.length && !/[\p{L}\p{N}]/u.test(mot) && mot !== '«') acc[acc.length - 1] += `\u00a0${mot}`
    else if (acc.at(-1) === '«') acc[acc.length - 1] += `\u00a0${mot}`
    else acc.push(mot)
    return acc
  }, [])

  const premier = Math.round(debut * PAS_PAR_SECONDE)
  const dernier = Math.max(premier + 1, Math.round(fin * PAS_PAR_SECONDE))
  const sonore = enveloppe ? tranchesSonores(enveloppe) : []
  let tranches = []
  for (let i = premier; i < dernier; i++) if (sonore[i]) tranches.push(i)
  if (tranches.length < groupes.length) tranches = Array.from({ length: dernier - premier }, (_, i) => premier + i)

  const poids = groupes.map((mot) => mot.length + 1)
  const total = poids.reduce((a, b) => a + b, 0)
  let cumul = 0
  return groupes.map((mot, n) => {
    const a = tranches[Math.floor((cumul / total) * tranches.length)]
    cumul += poids[n]
    const b = tranches[Math.min(tranches.length, Math.max(1, Math.floor((cumul / total) * tranches.length))) - 1] + 1
    return { debut_s: a / PAS_PAR_SECONDE, fin_s: Math.max(b, a + 1) / PAS_PAR_SECONDE, texte: mot }
  })
}

/** Nombre de mots prononcés ; une ponctuation isolée ne compte pas. */
export const compterMots = (texte) => texte.split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length

/** Débit et plus longue pause, entre le premier et le dernier mot. */
export function mesurer(segments, enveloppe) {
  if (!segments.length) return null
  const debut = segments[0].debut_s
  const fin = segments.at(-1).fin_s
  const nombre = segments.reduce((n, s) => n + compterMots(s.texte), 0)

  let pause = 0
  for (let i = 1; i < segments.length; i++) pause = Math.max(pause, segments[i].debut_s - segments[i - 1].fin_s)
  if (enveloppe) {
    const sonore = tranchesSonores(enveloppe)
    let suite = 0
    for (let i = Math.round(debut * PAS_PAR_SECONDE); i < Math.round(fin * PAS_PAR_SECONDE); i++) {
      suite = sonore[i] ? 0 : suite + 1
      pause = Math.max(pause, suite / PAS_PAR_SECONDE)
    }
  }
  return {
    mots_par_minute: Math.round(nombre / (Math.max(fin - debut, 1) / 60)),
    plus_longue_pause_s: Math.round(pause * 10) / 10,
  }
}
