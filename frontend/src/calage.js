// Calage du texte sur le son. Le modèle date les phrases à une seconde près au pire ;
// on retrouve leur place en cherchant, parmi les vraies pauses du son, celles qui
// donnent à chaque groupe de mots une durée en rapport avec sa longueur.
import { PAS_PAR_SECONDE, placerMots, tranchesSonores } from './signal.js'

const PAUSE_MIN = 0.1 * PAS_PAR_SECONDE
const GROUPE_MAX = 5 // groupes de mots dits d'une traite, sans pause entre eux
const PORTEE_S = 14 // durée la plus longue d'un tel ensemble

/** Coupe un texte après chaque signe de ponctuation suivi d'une espace. */
function groupesDe(texte) {
  return texte.split(/(?<=[,;:.!?…]["»”']?)\s+(?=[\p{L}\p{N}"«“¿¡])/u)
}

/**
 * Rend les segments avec des bornes calées et leurs `mots` datés. Si le son n'a pas de
 * pauses exploitables (musique de fond, bruit), les segments reviennent tels quels.
 */
export function caler(segments, enveloppe) {
  if (!segments.length) return segments
  const sonore = tranchesSonores(enveloppe)
  const premier = Math.max(0, sonore.indexOf(true))
  const dernier = sonore.lastIndexOf(true) + 1

  // Temps sonore cumulé, en secondes : les silences ne comptent pas dans une durée.
  const cumul = [0]
  sonore.forEach((s) => cumul.push(cumul.at(-1) + (s ? 1 / PAS_PAR_SECONDE : 0)))

  const pauses = []
  for (let i = premier, suite = 0; i < dernier; i++) {
    if (!sonore[i]) suite++
    else {
      if (suite >= PAUSE_MIN) pauses.push({ de: i - suite, a: i })
      suite = 0
    }
  }
  // Bornes possibles d'un ensemble : le début, chaque pause, la fin.
  const bornes = [{ de: premier, a: premier }, ...pauses, { de: dernier, a: dernier }]

  const groupes = segments.flatMap((s, segment) =>
    groupesDe(s.texte).map((texte, i) => ({ texte, segment, debutModele: i ? null : s.debut_s, poids: texte.length + 1 })))
  const total = groupes.reduce((n, g) => n + g.poids, 0)
  const parSigne = (cumul[dernier] - cumul[premier]) / total
  if (pauses.length < segments.length - 1 || !(parSigne > 0.02 && parSigne < 0.2)) return segments

  const poidsAvant = [0]
  groupes.forEach((g) => poidsAvant.push(poidsAvant.at(-1) + g.poids))

  // meilleur[g][b] : coût minimal pour avoir placé les g premiers groupes avant la borne b.
  const meilleur = Array.from({ length: groupes.length + 1 }, () => new Array(bornes.length).fill(null))
  meilleur[0][0] = { cout: 0 }
  for (let g = 0; g < groupes.length; g++) {
    for (let b = 0; b < bornes.length - 1; b++) {
      const etat = meilleur[g][b]
      if (!etat) continue
      const debut = bornes[b].a
      for (let c = b + 1; c < bornes.length && bornes[c].de - debut < PORTEE_S * PAS_PAR_SECONDE; c++) {
        const duree = cumul[bornes[c].de] - cumul[debut]
        for (let n = 1; n <= GROUPE_MAX && g + n <= groupes.length; n++) {
          const attendu = (poidsAvant[g + n] - poidsAvant[g]) * parSigne
          let cout = etat.cout + (duree - attendu) ** 2 / (attendu + 0.3)
          // L'horodatage du modèle sert d'indice, y compris pour une phrase prise dans l'ensemble.
          for (let i = g; i < g + n; i++) {
            if (groupes[i].debutModele === null) continue
            const part = (poidsAvant[i] - poidsAvant[g]) / (poidsAvant[g + n] - poidsAvant[g])
            const ecart = (debut + part * (bornes[c].de - debut)) / PAS_PAR_SECONDE - groupes[i].debutModele
            cout += Math.min(1.5, 0.12 * ecart * ecart)
          }
          // Une fin de phrase dite sans pause est rare ; une virgule, moins.
          for (let i = g; i < g + n - 1; i++) cout += /[.!?…]["»”']?$/u.test(groupes[i].texte) ? 0.6 : 0.08
          // Une pause nette laissée à l'intérieur de l'ensemble est suspecte.
          for (let p = b + 1; p < c; p++) cout += 0.6 * Math.min(0.5, (bornes[p].a - bornes[p].de) / PAS_PAR_SECONDE)
          if (!meilleur[g + n][c] || cout < meilleur[g + n][c].cout) meilleur[g + n][c] = { cout, g, b }
        }
      }
    }
  }

  let g = groupes.length
  let b = bornes.length - 1
  if (!meilleur[g][b]) return segments
  const mots = segments.map(() => [])
  while (g > 0) {
    const { g: avant, b: borne } = meilleur[g][b]
    const ensemble = groupes.slice(avant, g)
    const places = placerMots(
      {
        debut_s: bornes[borne].a / PAS_PAR_SECONDE,
        fin_s: bornes[b].de / PAS_PAR_SECONDE,
        texte: ensemble.map((e) => e.texte).join(' '),
      },
      enveloppe,
    )
    // Rend à chaque segment ses mots, dans l'ordre.
    let i = 0
    const parSegment = new Map()
    for (const groupe of ensemble) {
      const nombre = placerMots({ debut_s: 0, fin_s: 1, texte: groupe.texte }).length
      parSegment.set(groupe.segment, [...(parSegment.get(groupe.segment) ?? []), ...places.slice(i, i + nombre)])
      i += nombre
    }
    for (const [segment, liste] of parSegment) mots[segment].unshift(...liste)
    g = avant
    b = borne
  }
  return segments.map((s, i) =>
    mots[i].length ? { ...s, debut_s: mots[i][0].debut_s, fin_s: mots[i].at(-1).fin_s, mots: mots[i] } : s)
}
