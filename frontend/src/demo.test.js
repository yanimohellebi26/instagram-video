import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EXTRAITS } from './demo.js'
import { appliquerEvenement, decouperNdjson, etatInitial } from './pipeline.js'

const lire = (id) => {
  const texte = readFileSync(new URL(`../public/demo/${id}.ndjson`, import.meta.url), 'utf8')
  return decouperNdjson(texte).evenements.reduce(appliquerEvenement, etatInitial('fichier'))
}

describe('enregistrements de la démo', () => {
  it.each(['phare', 'renard'])('%s a des phrases datées et une analyse ancrée', (id) => {
    const { transcription, analyse } = lire(id)
    expect(transcription.segments.length).toBeGreaterThan(2)
    expect(analyse.resultat.themes.length).toBe(analyse.resultat.passages.themes.length)
    expect(analyse.resultat).not.toHaveProperty('traits_percus')
  })

  it('la musique ne donne aucun texte', () => {
    expect(lire('musique')).toMatchObject({ transcription: { texte: '', segments: [] }, analyse: { statut: 'ignoree' } })
  })

  it('indique une source pour chaque extrait', () => {
    EXTRAITS.forEach((e) => expect(e.sources.length).toBeGreaterThan(0))
  })
})
