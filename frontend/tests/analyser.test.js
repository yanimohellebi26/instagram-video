// @vitest-environment node
// Fonction en ligne : le modèle est simulé, le détecteur de parole est le vrai.
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { creerLimiteur } from '../api/_limites.js'
import { CADENCE, encoderWav } from '../src/signal.js'

// Deux secondes de l'extrait « phare », en PCM 16 bits à 16 kHz.
const parole = () => {
  const pcm = readFileSync(new URL('./parole.pcm', import.meta.url))
  return Float32Array.from({ length: pcm.length / 2 }, (_, i) => pcm.readInt16LE(i * 2) / 32768)
}
const arpege = (secondes = 3) =>
  Float32Array.from({ length: secondes * CADENCE }, (_, i) => {
    const t = i / CADENCE
    const note = [262, 330, 392, 523][Math.floor(t * 4) % 4]
    return 0.3 * Math.sin(2 * Math.PI * note * t) * Math.exp(-4 * (t % 0.25))
  })

const TRANSCRIPTION = {
  sons: 'voix',
  parole: true,
  langue: 'fr',
  segments: [
    { debut_s: 0, fin_s: 1.2, texte: 'Salut, ici Zélie,' },
    { debut_s: 1.2, fin_s: 2, texte: 'gardienne du phare.' },
  ],
}
const ANALYSE = {
  resume: 'Zélie se présente.',
  themes: [{ texte: 'présentation', passage: 1 }, { texte: 'phare', passage: 9 }],
  ton: { texte: 'amical', passage: 1 },
  style_communication: { texte: 'adresse directe', passage: 2 },
  public_cible: { texte: 'curieux', passage: 2 },
  traits_percus: ['enjouée'],
}
const reponseModele = (objet) =>
  Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(objet) }] } }] })

let POST, GET
beforeEach(async () => {
  vi.resetModules() // compteurs remis à zéro
  vi.stubEnv('VERTEX_API_KEY', 'cle-secrete')
  vi.stubEnv('VERTEX_PROJECT', 'projet')
  vi.stubEnv('GEMINI_MODEL', '')
  vi.stubGlobal('fetch', vi.fn(async (_, { body }) =>
    reponseModele(body.includes('inlineData') ? TRANSCRIPTION : ANALYSE)))
  ;({ GET, POST } = await import('../api/analyser.js'))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const envoyer = (corps, { type = 'audio/wav', ip = '1.2.3.4', langue = 'fr' } = {}) =>
  POST(new Request(`http://local/api/analyser?langue=${langue}`, {
    method: 'POST',
    headers: { 'Content-Type': type, 'x-forwarded-for': ip },
    body: corps,
  }))
const lire = async (reponse) => (await reponse.text()).trim().split('\n').map((l) => JSON.parse(l))

describe('POST /api/analyser', () => {
  it('transcrit puis analyse, avec les étapes du backend et sans traits perçus', async () => {
    const reponse = await envoyer(encoderWav(parole()))
    expect(reponse.headers.get('content-type')).toContain('application/x-ndjson')
    const evenements = await lire(reponse)

    expect(evenements.map((e) => [e.etape, e.statut])).toEqual([
      ['transcription', 'en_cours'],
      ['transcription', 'termine'],
      ['analyse', 'en_cours'],
      ['analyse', 'termine'],
    ])
    expect(evenements[1].texte).toBe('Salut, ici Zélie, gardienne du phare.')
    const { resultat } = evenements[3]
    expect(resultat).not.toHaveProperty('traits_percus')
    expect(resultat.themes).toEqual(['présentation', 'phare'])
    // Le passage 9 n'existe pas : la note n'est ancrée nulle part.
    expect(resultat.passages.themes).toEqual([0, null])
    expect(resultat.mesures.mots_par_minute).toBeGreaterThan(0)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('envoie la clé dans un en-tête et ne la renvoie jamais', async () => {
    const texte = await (await envoyer(encoderWav(parole()))).text()
    const [adresse, options] = fetch.mock.calls[0]
    expect(adresse).not.toContain('cle-secrete')
    expect(options.headers['x-goog-api-key']).toBe('cle-secrete')
    expect(texte).not.toContain('cle-secrete')
  })

  it('transcrit une voix enregistrée très bas', async () => {
    const evenements = await lire(await envoyer(encoderWav(parole().map((v) => v * 0.01))))
    expect(evenements[1].texte).toBe('Salut, ici Zélie, gardienne du phare.')
  })

  it('garde une première phrase datée dans le silence du début, écarte un ajout loin de la voix', async () => {
    const voix = parole()
    const son = new Float32Array(voix.length + 7 * CADENCE)
    son.set(voix, 2 * CADENCE)
    fetch.mockImplementation(async (_, { body }) => reponseModele(body.includes('inlineData')
      ? {
          ...TRANSCRIPTION,
          segments: [
            { debut_s: 0, fin_s: 1.8, texte: 'Salut, ici Zélie,' },
            { debut_s: 2.6, fin_s: 4, texte: 'gardienne du phare.' },
            { debut_s: 7, fin_s: 8.5, texte: 'Merci d’avoir regardé.' },
          ],
        }
      : ANALYSE))
    const evenements = await lire(await envoyer(encoderWav(son)))
    expect(evenements[1].texte).toBe('Salut, ici Zélie, gardienne du phare.')
    expect(evenements[1].segments[0].debut_s).toBeGreaterThanOrEqual(1.9)
  })

  it.each([['un arpège', arpege()], ['un arpège très bas', arpege().map((v) => v * 0.02)], ['un silence', new Float32Array(CADENCE * 2)]])(
    "%s ne donne aucun texte et n'appelle pas le modèle",
    async (_, son) => {
      const evenements = await lire(await envoyer(encoderWav(son)))
      expect(evenements[1]).toMatchObject({ statut: 'termine', texte: '', segments: [] })
      expect(evenements.at(-1)).toMatchObject({ etape: 'analyse', statut: 'ignoree' })
      expect(fetch).not.toHaveBeenCalled()
    },
  )

  it("s'arrête à un appel si le modèle n'entend pas de parole", async () => {
    fetch.mockImplementation(async () => reponseModele({ ...TRANSCRIPTION, parole: false }))
    const evenements = await lire(await envoyer(encoderWav(parole())))
    expect(evenements[1].texte).toBe('')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['un autre type', () => [encoderWav(parole()), { type: 'video/mp4' }], 415],
    ['un faux WAV', () => [new Uint8Array(100)], 415],
    ['un corps vide', () => [new Uint8Array(0)], 415],
    ['plus de 2 minutes', () => [encoderWav(new Float32Array(CADENCE * 122))], 413],
    ['une langue inconnue', () => [encoderWav(parole()), { langue: 'français' }], 422],
  ])('refuse %s sans appeler le modèle', async (_, requete, statut) => {
    const reponse = await envoyer(...requete())
    expect(reponse.status).toBe(statut)
    expect((await reponse.json()).detail).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('répond 429 à la 7e analyse du même visiteur, sans gêner les autres', async () => {
    const wav = encoderWav(new Float32Array(CADENCE))
    for (let i = 0; i < 6; i++) expect((await envoyer(wav)).status).toBe(200)
    const reponse = await envoyer(wav)
    expect(reponse.status).toBe(429)
    expect(Number(reponse.headers.get('retry-after'))).toBeGreaterThan(3000)
    expect((await reponse.json()).detail).toContain('6 analyses')
    expect((await envoyer(wav, { ip: '5.6.7.8' })).status).toBe(200)
  })

  it.each([
    [async () => new Response('détail interne', { status: 500 }), 'HTTP 500'],
    [async () => new Response('', { status: 429 }), 'saturé'],
    [async () => { throw new TypeError('réseau') }, 'injoignable'],
    [async () => Response.json({ candidates: [{ content: { parts: [{ text: '{"tronq' }] } }] }), 'illisible'],
  ])('signale une panne du modèle dans le flux (%#)', async (panne, attendu) => {
    fetch.mockImplementation(panne)
    const texte = await (await envoyer(encoderWav(parole()))).text()
    expect(JSON.parse(texte.trim().split('\n').at(-1))).toMatchObject({ etape: 'transcription', statut: 'erreur' })
    expect(texte).toContain(attendu)
    expect(texte).not.toContain('détail interne')
  })

  it('relance une demande restée sans réponse, et abandonne la première', async () => {
    const vraiMinuteur = globalThis.setTimeout
    vi.stubGlobal('setTimeout', (f, ms, ...a) => vraiMinuteur(f, ms === 10_000 ? 20 : ms, ...a))
    let premiere
    fetch.mockImplementationOnce((_, { signal }) => {
      premiere = signal
      return new Promise((_, rejeter) => signal.addEventListener('abort', () => rejeter(signal.reason)))
    })
    const evenements = await lire(await envoyer(encoderWav(parole())))
    expect(evenements.at(-1)).toMatchObject({ etape: 'analyse', statut: 'termine' })
    expect(premiere.aborted).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('sans clé, répond 503 et annonce que le direct est coupé', async () => {
    expect(await GET().json()).toEqual({ en_direct: true })
    vi.stubEnv('VERTEX_API_KEY', '')
    expect(await GET().json()).toEqual({ en_direct: false })
    expect((await envoyer(encoderWav(parole()))).status).toBe(503)
  })
})

describe('creerLimiteur', () => {
  it('oublie les analyses de plus d’une heure et plafonne la journée', () => {
    let t = 0
    const compter = creerLimiteur({ parHeure: 1, parJour: 2, maintenant: () => t })
    compter('a')
    expect(() => compter('a')).toThrow('Réessayez dans 60 min')
    t = 3600_001
    compter('a')
    expect(() => compter('b')).toThrow('pour aujourd’hui')
    t = 25 * 3600_000
    expect(() => compter('b')).not.toThrow()
  })
})
