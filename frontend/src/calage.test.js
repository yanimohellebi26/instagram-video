import { describe, expect, it } from 'vitest'
import { caler } from './calage.js'
import { CADENCE, calculerEnveloppe } from './signal.js'

/** Enveloppe d'un son audible seulement dans les `plages` données. */
const enveloppe = (duree, ...plages) =>
  calculerEnveloppe(Float32Array.from({ length: duree * CADENCE }, (_, i) =>
    plages.some(([a, b]) => i >= a * CADENCE && i < b * CADENCE) ? 0.5 * Math.sin(i / 5) : 0))

describe('caler', () => {
  // Trois phrases de longueurs différentes, séparées par des pauses franches.
  const son = enveloppe(12, [0.5, 1.5], [2, 5], [5.5, 6.5], [7, 11])
  const segments = [
    { debut_s: 0.5, fin_s: 2.5, texte: 'Bonjour tous.' },
    { debut_s: 2.5, fin_s: 4, texte: 'Voici une phrase nettement plus longue, puis la suite.' },
    { debut_s: 4, fin_s: 11, texte: 'Et une dernière phrase, longue elle aussi pour finir.' },
  ]

  it('corrige des horodatages décalés de plus d’une seconde', () => {
    const cales = caler(segments, son)
    expect(cales.map((s) => [s.debut_s, s.fin_s])).toEqual([[0.5, 1.5], [2, 6.5], [7, 11]])
    expect(cales.map((s) => s.mots.map((m) => m.texte).join(' '))).toEqual(segments.map((s) => s.texte))
  })

  it('rend des mots dans l’ordre, sans chevauchement', () => {
    const mots = caler(segments, son).flatMap((s) => s.mots)
    mots.forEach((m, i) => {
      expect(m.fin_s).toBeGreaterThan(m.debut_s)
      if (i) expect(m.debut_s).toBeGreaterThanOrEqual(mots[i - 1].debut_s)
    })
  })

  it('garde les horodatages du modèle quand le son n’a pas de pauses', () => {
    expect(caler(segments, enveloppe(12, [0, 12]))).toBe(segments)
    expect(caler([], son)).toEqual([])
  })

  it('reste rapide sur 2 minutes', () => {
    // 90 pauses, écrites directement dans l'enveloppe (50 points par seconde).
    const dense = Float32Array.from({ length: 6000 }, (_, i) => (i % 67 < 55 ? 0.5 : 0))
    const longs = Array.from({ length: 45 }, (_, i) => ({ debut_s: i * 2.66, fin_s: i * 2.66 + 2.5, texte: 'Une phrase, coupée en deux.' }))
    const debut = performance.now()
    expect(caler(longs, dense)).toHaveLength(45)
    expect(performance.now() - debut).toBeLessThan(500)
  })
})
