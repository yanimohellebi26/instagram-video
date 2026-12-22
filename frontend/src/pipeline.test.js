import { describe, expect, it, vi } from 'vitest'
import { appliquerEvenement, decouperNdjson, etapesPour, etatInitial, lancerAnalyse, messageErreurHttp } from './pipeline.js'

describe('decouperNdjson', () => {
  it('garde la ligne incomplète pour le prochain morceau', () => {
    const { evenements, reste } = decouperNdjson('{"etape":"audio","statut":"en_cours"}\n{"etape":"au')
    expect(evenements).toEqual([{ etape: 'audio', statut: 'en_cours' }])
    expect(reste).toBe('{"etape":"au')
  })

  it('ignore les lignes vides', () => {
    expect(decouperNdjson('\n\n{"a":1}\n').evenements).toEqual([{ a: 1 }])
  })
})

describe('appliquerEvenement', () => {
  it("met à jour l'étape visée sans toucher aux autres", () => {
    const etat = appliquerEvenement(etatInitial(), { etape: 'transcription', statut: 'termine', texte: 'Salut' })
    expect(etat.transcription).toEqual({ statut: 'termine', texte: 'Salut' })
    expect(etat.telechargement).toEqual({ statut: 'attente' })
  })

  it('ignore une étape inconnue', () => {
    const etat = etatInitial()
    expect(appliquerEvenement(etat, { etape: 'inconnue', statut: 'termine' })).toBe(etat)
  })
})

describe('etapesPour', () => {
  it('commence par un téléchargement pour un lien, par un import pour un fichier', () => {
    expect(etapesPour('lien').map((e) => e.id)).toEqual(['telechargement', 'audio', 'transcription', 'analyse'])
    expect(Object.keys(etatInitial('fichier'))).toEqual(['import', 'audio', 'transcription', 'analyse'])
  })
})

describe('messageErreurHttp', () => {
  it('reprend les messages de validation de FastAPI', () => {
    const corps = { detail: [{ msg: 'Value error, lien de publication Instagram attendu' }] }
    expect(messageErreurHttp(422, corps)).toBe('lien de publication Instagram attendu')
  })

  it('se rabat sur le code HTTP', () => {
    expect(messageErreurHttp(500, null)).toBe('Erreur HTTP 500')
  })
})

describe('lancerAnalyse', () => {
  it('relaie chaque événement, même coupé entre deux morceaux', async () => {
    const morceaux = ['{"etape":"telechargement","statut":"en_co', 'urs"}\n{"etape":"telechargement","statut":"termine"}']
    const encodeur = new TextEncoder()
    const corps = new ReadableStream({
      start(controleur) {
        morceaux.forEach((m) => controleur.enqueue(encodeur.encode(m)))
        controleur.close()
      },
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(corps, { status: 200 })))

    const recus = []
    await lancerAnalyse({ apiUrl: 'http://api', url: 'u', langue: 'fr', surEvenement: (e) => recus.push(e) })

    expect(recus.map((e) => e.statut)).toEqual(['en_cours', 'termine'])
    expect(fetch).toHaveBeenCalledWith('http://api/analyser', expect.objectContaining({ method: 'POST' }))
    vi.unstubAllGlobals()
  })

  it('envoie un fichier local en formulaire', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 200 })))
    const fichier = new File(['son'], 'extrait.mp3')

    await lancerAnalyse({ apiUrl: 'http://api', fichier, langue: 'fr', surEvenement: () => {} })

    const [adresse, options] = fetch.mock.calls[0]
    expect(adresse).toBe('http://api/analyser-fichier')
    expect(options.body.get('fichier').name).toBe('extrait.mp3')
    expect(options.body.get('langue')).toBe('fr')
    // Le navigateur doit poser lui-même le type, avec le séparateur du formulaire.
    expect(options.headers).toBeUndefined()
    vi.unstubAllGlobals()
  })

  it("lève une erreur lisible quand l'API refuse la requête", async () => {
    const corps = JSON.stringify({ detail: [{ msg: 'Value error, code de langue ISO 639-1 attendu' }] })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(corps, { status: 422 })))

    await expect(
      lancerAnalyse({ apiUrl: 'http://api', url: 'u', langue: 'xx', surEvenement: () => {} }),
    ).rejects.toThrow('code de langue ISO 639-1 attendu')
    vi.unstubAllGlobals()
  })
})
