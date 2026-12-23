// Garde-fous de la démo publique : analyses par visiteur et par jour.
// Les compteurs vivent en mémoire, donc chaque instance Vercel a les siens :
// c'est un frein à l'abus, pas un compte exact.

const HEURE = 3600_000
const JOUR = 24 * HEURE

export class LimiteAtteinte extends Error {
  constructor(message, attenteMs) {
    super(message)
    this.attenteS = Math.max(1, Math.ceil(attenteMs / 1000))
  }
}

export function creerLimiteur({ parHeure, parJour, maintenant = Date.now }) {
  const parVisiteur = new Map()
  let toutes = []

  return function compter(visiteur) {
    const t = maintenant()
    toutes = toutes.filter((d) => d > t - JOUR)
    for (const [cle, dates] of parVisiteur) {
      const recentes = dates.filter((d) => d > t - HEURE)
      if (recentes.length) parVisiteur.set(cle, recentes)
      else parVisiteur.delete(cle)
    }

    if (toutes.length >= parJour) {
      throw new LimiteAtteinte(
        'La démo a atteint son nombre d’analyses pour aujourd’hui. Les extraits enregistrés restent disponibles.',
        toutes[0] + JOUR - t,
      )
    }
    const siennes = parVisiteur.get(visiteur) ?? []
    if (siennes.length >= parHeure) {
      const attente = siennes[0] + HEURE - t
      throw new LimiteAtteinte(
        `Vous avez lancé ${parHeure} analyses en une heure, le maximum de la démo. Réessayez dans ${Math.ceil(attente / 60_000)} min.`,
        attente,
      )
    }
    parVisiteur.set(visiteur, [...siennes, t])
    toutes.push(t)
  }
}
