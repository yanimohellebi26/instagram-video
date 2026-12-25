import { describe, expect, it } from 'vitest'
import {
  CADENCE, ErreurWav, calculerEnveloppe, encoderWav, estMuet, lireWav, melanger, mesurer, placerMots, recaler, remonter,
} from './signal.js'

/** Son de `duree` secondes, audible seulement dans les `plages` données. */
const son = (duree, ...plages) =>
  Float32Array.from({ length: duree * CADENCE }, (_, i) =>
    plages.some(([a, b]) => i >= a * CADENCE && i < b * CADENCE) ? 0.5 * Math.sin(i / 5) : 0)

describe('WAV', () => {
  it('se relit à l’identique, au bruit de quantification près', () => {
    const octets = new Uint8Array(encoderWav(Float32Array.of(0, 0.5, -0.5, 1, -2)))
    expect(octets.length).toBe(44 + 10)
    const relu = lireWav(octets)
    ;[0, 0.5, -0.5, 1, -1].forEach((v, i) => expect(relu[i]).toBeCloseTo(v, 3))
  })

  it('tient 2 minutes sous la limite de 4,5 Mo de Vercel', () => {
    expect(encoderWav(new Float32Array(120 * CADENCE)).byteLength).toBeLessThan(4.5e6)
  })

  it('refuse un contenu abîmé ou d’un autre format', () => {
    const octets = new Uint8Array(encoderWav(son(1, [0, 1])))
    expect(() => lireWav(octets.slice(0, 44))).toThrow(ErreurWav)
    const stereo = octets.slice()
    stereo[22] = 2
    expect(() => lireWav(stereo)).toThrow('mono 16 bits')
    expect(() => lireWav(new Uint8Array(200))).toThrow('WAV attendu')
  })
})

it('mélange les canaux par leur moyenne', () => {
  expect([...melanger([Float32Array.of(1, 0), Float32Array.of(0, 0.5)])]).toEqual([0.5, 0.25])
})

it('distingue un son muet d’un son audible', () => {
  expect(estMuet(calculerEnveloppe(son(3)))).toBe(true)
  expect(estMuet(calculerEnveloppe(son(3, [1, 2])))).toBe(false)
})

it('remonte une voix trop faible, sans toucher au silence ni à un niveau normal', () => {
  const normal = son(3, [1, 2])
  expect(remonter(normal)).toBe(normal)
  const faible = normal.map((v) => v * 0.01)
  faible[0] = 0.4 // un choc isolé ne doit pas masquer la voix
  expect(estMuet(calculerEnveloppe(faible))).toBe(true)
  expect(estMuet(calculerEnveloppe(remonter(faible)))).toBe(false)
  const souffle = normal.map((v) => v * 0.001)
  expect(remonter(souffle)).toBe(souffle)
})

describe('recaler', () => {
  const enveloppe = calculerEnveloppe(son(6, [1, 2], [3, 5]))

  it('ramène les bornes sur la voix', () => {
    const [a, b] = recaler([{ debut_s: 0.7, fin_s: 2.3, texte: 'un' }, { debut_s: 2.8, fin_s: 5.3, texte: 'deux' }], enveloppe)
    expect(a).toMatchObject({ debut_s: 1, fin_s: 2 })
    expect(b).toMatchObject({ debut_s: 3, fin_s: 5 })
  })

  it('place la limite entre deux phrases sur la pause voisine', () => {
    const [a, b] = recaler([{ debut_s: 1, fin_s: 2.6, texte: 'un' }, { debut_s: 2.6, fin_s: 5, texte: 'deux' }], enveloppe)
    expect([a.fin_s, b.debut_s]).toEqual([2, 3])
    const [c, d] = recaler([{ debut_s: 1, fin_s: 1.7, texte: 'un' }, { debut_s: 1.7, fin_s: 5, texte: 'deux' }], enveloppe)
    expect(c.fin_s).toBe(2)
    expect(d.debut_s).toBeGreaterThan(2)
  })

  it('écarte l’inutilisable et supprime les chevauchements', () => {
    const segments = recaler([
      { debut_s: 1.5, fin_s: 4, texte: 'b' },
      { debut_s: 1, fin_s: 2, texte: 'a' },
      { debut_s: 3, fin_s: 4, texte: '  ' },
      { debut_s: 40, fin_s: 41, texte: 'hors du son' },
      { debut_s: 'x', fin_s: 2, texte: 'illisible' },
    ], enveloppe)
    expect(segments.map((s) => s.texte)).toEqual(['a', 'b'])
    expect(segments[1].debut_s).toBeGreaterThanOrEqual(segments[0].fin_s)
    expect(recaler(null, enveloppe)).toEqual([])
  })
})

describe('placerMots', () => {
  it('saute les silences et garde la ponctuation avec son mot', () => {
    const enveloppe = calculerEnveloppe(son(4, [0, 1], [3, 4]))
    const mots = placerMots({ debut_s: 0, fin_s: 4, texte: 'avant après ?' }, enveloppe)
    expect(mots.map((m) => m.texte)).toEqual(['avant', 'après\u00a0?'])
    expect(mots[0].fin_s).toBeLessThanOrEqual(1)
    expect(mots[1].fin_s).toBe(4)
  })

  it('garde les mots déjà datés par le backend', () => {
    const mots = [{ debut_s: 0, fin_s: 1, texte: 'daté' }]
    expect(placerMots({ debut_s: 0, fin_s: 1, texte: 'daté', mots })).toBe(mots)
  })
})

it('mesure le débit et la plus longue pause', () => {
  const segments = [{ debut_s: 0, fin_s: 10, texte: 'un deux trois ?' }, { debut_s: 12, fin_s: 30, texte: 'quatre cinq' }]
  expect(mesurer(segments)).toEqual({ mots_par_minute: 10, plus_longue_pause_s: 2 })
  expect(mesurer([])).toBeNull()
})
