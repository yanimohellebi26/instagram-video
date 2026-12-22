import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EXTRAITS, rejouer } from './demo.js'
import { appliquerEvenement, etatInitial } from './pipeline.js'

const lire = (id) => readFileSync(new URL(`../public/demo/${id}.ndjson`, import.meta.url), 'utf8')

afterEach(() => vi.useRealTimers())

describe('enregistrements de la démo', () => {
  it.each(EXTRAITS.map((e) => e.id))("%s va jusqu'à l'analyse, avec ses six champs", async (id) => {
    vi.useFakeTimers()
    let etat = etatInitial('fichier')
    const fin = rejouer(lire(id), { surEvenement: (e) => (etat = appliquerEvenement(etat, e)) })
    await vi.runAllTimersAsync()
    await fin

    expect(Object.values(etat).map((e) => e.statut)).toEqual(['termine', 'termine', 'termine', 'termine'])
    expect(Object.keys(etat.analyse.resultat)).toHaveLength(6)
  })

  it("la musique donne une transcription vide", () => {
    const transcription = lire('musique').split('\n').map((l) => l && JSON.parse(l)).find((e) => e.texte != null)
    expect(transcription.texte).toBe('')
  })

  it('indique une source pour chaque extrait', () => {
    EXTRAITS.forEach((e) => expect(e.sources.length).toBeGreaterThan(0))
  })
})

describe('rejouer', () => {
  const flux = '{"etape":"audio","statut":"en_cours","t_ms":0}\n{"etape":"audio","statut":"termine","t_ms":500}\n'

  it("respecte le rythme de l'exécution d'origine", async () => {
    vi.useFakeTimers()
    const recus = []
    const fin = rejouer(flux, { surEvenement: (e) => recus.push(e) })
    await vi.advanceTimersByTimeAsync(499)
    expect(recus).toEqual([{ etape: 'audio', statut: 'en_cours' }])
    await vi.advanceTimersByTimeAsync(1)
    await fin
    expect(recus).toHaveLength(2)
  })

  it("s'arrête quand un autre extrait est lancé", async () => {
    const controleur = new AbortController()
    const recus = []
    const fin = rejouer(flux, { surEvenement: (e) => recus.push(e), signal: controleur.signal })
    const verification = expect(fin).rejects.toMatchObject({ name: 'AbortError' })
    controleur.abort()
    await verification
    expect(recus.length).toBeLessThan(2)
  })
})
