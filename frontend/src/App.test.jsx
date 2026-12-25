// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App.jsx'

let racine, page, dureeSon, niveau, repondre

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  dureeSon = 24
  niveau = 0.4
  // jsdom ne décode pas le son : le navigateur est simulé, le reste est réel.
  vi.stubGlobal('OfflineAudioContext', class {
    decodeAudioData = async () => ({
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(dureeSon * 16000).fill(niveau),
    })
  })
  URL.createObjectURL = () => 'blob:son'
  URL.revokeObjectURL = () => {}
  HTMLCanvasElement.prototype.getContext = () => null
  HTMLMediaElement.prototype.pause = () => {}
  HTMLMediaElement.prototype.play = vi.fn(async () => {})
  Blob.prototype.arrayBuffer ??= async () => new ArrayBuffer(8)
  repondre = async () => Response.json({ detail: 'Vous avez lancé 6 analyses en une heure.' }, { status: 429 })
  vi.stubGlobal('fetch', vi.fn(async (adresse, options) => {
    if (adresse === '/api/analyser') return Response.json({ en_direct: true })
    if (adresse.startsWith('/api/')) return repondre(adresse, options)
    return new Response(readFileSync(resolve(import.meta.dirname, `../public${adresse}`)))
  }))
  page = document.body.appendChild(document.createElement('div'))
})

afterEach(async () => {
  await act(async () => racine.unmount())
  page.remove()
  vi.unstubAllGlobals()
})

const attendre = (verifier) => vi.waitFor(async () => {
  await act(async () => new Promise((r) => setTimeout(r, 5)))
  verifier()
})
const ouvrir = async () => {
  racine = createRoot(page)
  await act(async () => racine.render(<App enLigne />))
  await attendre(() => expect(page.querySelectorAll('.passage').length).toBeGreaterThan(2))
}
const bouton = (texte) => [...page.querySelectorAll('button')].find((b) => b.textContent.includes(texte))
const deposer = (nom = 'video.mp4') => act(async () => {
  const evt = new Event('drop', { bubbles: true, cancelable: true })
  evt.dataTransfer = { files: [new File(['x'], nom)] }
  page.querySelector('.page').dispatchEvent(evt)
})
const appels = () => fetch.mock.calls.filter(([a]) => a.startsWith('/api/analyser?'))

it("s'ouvre sur un extrait annoncé comme enregistré, notes ancrées à leur phrase", async () => {
  await ouvrir()
  expect(page.querySelector('.etat').textContent).toContain('Extrait enregistré')
  expect(page.querySelector('.passage .notes')).not.toBeNull()
  expect(page.querySelectorAll('.mot').length).toBeGreaterThan(5)
  expect(appels()).toHaveLength(0)
})

it('un clic sur une phrase déplace le lecteur et lance la lecture', async () => {
  await ouvrir()
  await act(async () => page.querySelectorAll('.passage button')[2].click())
  expect(page.querySelector('audio').currentTime).toBeCloseTo(8.64)
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalled()
})

it("l'extrait musical affiche l'état sans parole", async () => {
  await ouvrir()
  await act(async () => bouton('Arpèges').click())
  await attendre(() => expect(page.querySelector('.etat').textContent).toContain('Aucune parole détectée'))
  expect(page.querySelector('.passages')).toBeNull()
  expect(page.querySelector('.feuille--vide').textContent).toContain('Personne ne parle')
})

it('compte et corrige les mots mal compris quand le texte lu est connu', async () => {
  await ouvrir()
  expect(page.querySelector('.chiffre').textContent).toMatch(/Mot mal compris1\s*sur 68/)
  expect(page.querySelector('.passage del').textContent).toBe('cousins')
  expect(page.querySelector('.passage ins').textContent.trim()).toBe('cousines')
  expect(page.querySelectorAll('.passage .onde').length).toBe(6)
})

it("envoie un WAV, jamais le fichier d'origine, et affiche le quota atteint", async () => {
  await ouvrir()
  await deposer()
  await attendre(() => expect(page.querySelector('[role=alert]')?.textContent).toContain('6 analyses en une heure'))
  const [, options] = appels()[0]
  expect(options.headers['Content-Type']).toBe('audio/wav')
  expect(new TextDecoder().decode(options.body.slice(0, 4))).toBe('RIFF')
})

it('au-delà de 2 minutes, propose de garder le début', async () => {
  await ouvrir()
  dureeSon = 130
  await deposer()
  await attendre(() => expect(page.querySelector('[role=alert]')?.textContent).toContain('2:10'))
  expect(appels()).toHaveLength(0)
  await act(async () => bouton('Garder les 2').click())
  await attendre(() => expect(appels()).toHaveLength(1))
  expect(appels()[0][1].body.byteLength).toBe(44 + 120 * 32000)
})

it("n'envoie pas un son muet", async () => {
  await ouvrir()
  niveau = 0
  await deposer()
  await attendre(() => expect(page.querySelector('.etat').textContent).toContain('Aucune parole détectée'))
  expect(appels()).toHaveLength(0)
})

it('sans clé, coupe le direct et garde les extraits', async () => {
  const normal = fetch.getMockImplementation()
  fetch.mockImplementation(async (a, o) => (a === '/api/analyser' ? Response.json({ en_direct: false }) : normal(a, o)))
  await ouvrir()
  expect(page.querySelector('input[type=file]').disabled).toBe(true)
  expect(bouton('Parler au micro').disabled).toBe(true)
  expect(page.textContent).toContain('n’est pas disponible pour le moment')
})
