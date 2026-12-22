// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Demo from './Demo.jsx'

let racine
let page

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (adresse) => new Response(readFileSync(resolve(import.meta.dirname, `../public${adresse}`)))),
  )
  page = document.body.appendChild(document.createElement('div'))
  racine = createRoot(page)
  await act(async () => racine.render(<Demo />))
})

afterEach(async () => {
  await act(async () => racine.unmount())
  page.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function choisir(numero) {
  await act(async () => page.querySelectorAll('.extrait button')[numero].click())
  await act(async () => vi.runAllTimersAsync())
}

it('annonce des résultats enregistrés et propose trois extraits à écouter', () => {
  expect(page.textContent).toContain('Résultats enregistrés')
  expect(page.querySelectorAll('.extrait audio')).toHaveLength(3)
})

it.each([
  [0, 'gardienne du phare', 'humoristique'],
  [1, 'A famished fox', 'narratif'],
  [2, '(aucune parole détectée)', 'aucun propos à analyser'],
])("l'extrait %i affiche sa transcription et son analyse", async (numero, transcription, analyse) => {
  await choisir(numero)
  expect(page.querySelectorAll('.etape--termine')).toHaveLength(4)
  expect(page.querySelector('.transcription').textContent).toContain(transcription)
  expect(page.querySelector('.analyse').textContent).toContain(analyse)
})

it("remplace les résultats quand on change d'extrait en cours de relecture", async () => {
  await act(async () => page.querySelectorAll('.extrait button')[0].click())
  await choisir(2)
  expect(page.querySelector('.transcription').textContent).toBe('(aucune parole détectée)')
  expect(page.querySelector('[role=alert]')).toBeNull()
})
