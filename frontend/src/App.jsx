import { useCallback, useEffect, useRef, useState } from 'react'
import Bande from './Bande.jsx'
import Texte from './Texte.jsx'
import { EXTRAITS, chargerEnregistrement } from './demo.js'
import { appliquerEvenement, directDisponible, etatInitial, lancerAnalyse, lancerEnLigne } from './pipeline.js'
import { CADENCE, DUREE_MAX_S, estMuet, mesurer } from './signal.js'
import { ErreurSon, decoder, enregistrerMicro, preparer } from './son.js'

const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')
const DEPOT = 'https://github.com/yanimohellebi26/instagram-video'
const FORMATS = 'video/*,audio/*,.mkv,.opus'

const LANGUES = [
  ['auto', 'détectée automatiquement'],
  ['fr', 'français'],
  ['en', 'anglais'],
  ['es', 'espagnol'],
  ['de', 'allemand'],
  ['it', 'italien'],
  ['pt', 'portugais'],
  ['ar', 'arabe'],
]

const horloge = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Une seule ligne pour dire où en est le traitement. */
function ligneEtat({ phase, etapes, extrait }) {
  if (phase === 'micro') return 'Enregistrement en cours. 2 minutes au plus.'
  if (phase === 'decodage') return 'Lecture du son dans votre navigateur…'
  const { transcription, analyse } = etapes
  if (analyse.statut === 'en_cours') return 'Texte transcrit. Analyse en cours…'
  if (transcription.statut === 'en_cours') return 'Transcription en cours…'
  if (phase === 'analyse') return 'Préparation du son…'
  if (transcription.texte === '') return 'Aucune parole détectée dans ce son : rien à transcrire.'
  if (extrait && transcription.statut === 'termine') return 'Extrait enregistré : transcrit et analysé par Gemini 3.5 Flash le 23 décembre 2026.'
  if (analyse.statut === 'termine') return 'Transcription et analyse terminées.'
  if (analyse.statut === 'ignoree') return `Transcription terminée. ${analyse.message}`
  return ''
}

function erreurDes(etapes) {
  return Object.values(etapes).find((e) => e.statut === 'erreur')?.message
}

export default function App({ enLigne }) {
  const [phase, setPhase] = useState('repos') // repos, decodage, micro, analyse
  const [etapes, setEtapes] = useState(() => etatInitial('fichier'))
  const [son, setSon] = useState(null) // { url, enveloppe, duree, wav?, nom }
  const [extrait, setExtrait] = useState(null)
  const [tropLong, setTropLong] = useState(null)
  const [erreur, setErreur] = useState(null)
  const [langue, setLangue] = useState('auto')
  const [url, setUrl] = useState('')
  const [direct, setDirect] = useState(enLigne ? null : true)
  const [survol, setSurvol] = useState(false)
  const [joue, setJoue] = useState(false)
  const [temps, setTemps] = useState(0)
  const [lance, setLance] = useState(0) // nombre d'actions du visiteur

  const audio = useRef(null)
  const resultat = useRef(null)
  const travail = useRef(null)
  const micro = useRef(null)
  const ondeMicro = useRef({ temps: 0, enveloppe: null })

  // Un nouveau travail interrompt le précédent et vide l'écran.
  const commencer = useCallback((nouvellePhase, { defiler = true } = {}) => {
    travail.current?.abort()
    micro.current?.annuler()
    micro.current = null
    audio.current?.pause()
    travail.current = new AbortController()
    setPhase(nouvellePhase)
    setEtapes(etatInitial('fichier'))
    setSon(null)
    setExtrait(null)
    setTropLong(null)
    setErreur(null)
    setTemps(0)
    if (defiler) setLance((n) => n + 1)
    return travail.current.signal
  }, [])

  const echouer = useCallback((e, signal) => {
    if (signal.aborted || e.name === 'AbortError') return
    setPhase('repos')
    if (e instanceof TypeError) setErreur(enLigne ? 'La connexion a échoué. Vérifiez votre réseau, puis réessayez.' : `API injoignable (${API_URL}). Le backend est-il lancé ?`)
    else setErreur(e.message)
  }, [enLigne])

  const ouvrirExtrait = useCallback(async (id, options) => {
    const signal = commencer('decodage', options)
    const choisi = EXTRAITS.find((e) => e.id === id)
    setExtrait(choisi)
    try {
      const adresse = `/demo/${id}.mp3`
      const [reponse, evenements] = await Promise.all([fetch(adresse, { signal }), chargerEnregistrement(id, signal)])
      const { url: lecture, enveloppe, duree } = preparer(await decoder(await reponse.blob()))
      if (signal.aborted) return URL.revokeObjectURL(lecture)
      setSon({ url: lecture, enveloppe, duree, nom: choisi.titre })
      setEtapes(evenements.reduce(appliquerEvenement, etatInitial('fichier')))
      setPhase('repos')
    } catch (e) {
      echouer(e, signal)
    }
  }, [commencer, echouer])

  useEffect(() => {
    if (enLigne) directDisponible().then(setDirect)
    // La page s'ouvre sur un extrait, pour montrer la bande tout de suite.
    ouvrirExtrait('phare', { defiler: false })
    return () => {
      travail.current?.abort()
      micro.current?.annuler()
    }
  }, [enLigne, ouvrirExtrait])

  // Chaque lancement amène au résultat ; la zone garde alors la hauteur de l'écran,
  // sans quoi la page vidée serait trop courte pour défiler jusque-là.
  useEffect(() => {
    if (!lance) return
    const doux = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    resultat.current?.scrollIntoView?.({ behavior: doux ? 'smooth' : 'auto', block: 'start' })
  }, [lance])

  // Libère le son précédent quand il est remplacé.
  useEffect(() => () => son && URL.revokeObjectURL(son.url), [son])

  async function analyser(source, signal) {
    setPhase('analyse')
    const surEvenement = (e) => !signal.aborted && setEtapes((courant) => appliquerEvenement(courant, e))
    try {
      if (enLigne && estMuet(source.enveloppe)) {
        // Rien d'audible : inutile d'envoyer le son.
        surEvenement({ etape: 'transcription', statut: 'termine', texte: '', segments: [] })
        surEvenement({ etape: 'analyse', statut: 'ignoree', message: 'Aucune parole détectée : rien à analyser.' })
      } else if (enLigne) {
        await lancerEnLigne({ wav: source.wav, langue, surEvenement, signal })
      } else {
        await lancerAnalyse({ apiUrl: API_URL, fichier: source.fichier, url: source.lien, langue, surEvenement, signal })
      }
      if (!signal.aborted) setPhase('repos')
    } catch (e) {
      echouer(e, signal)
    }
  }

  async function ouvrirFichier(fichier, nom = fichier.name) {
    const signal = commencer('decodage')
    try {
      const echantillons = await decoder(fichier).catch((e) => {
        if (enLigne) throw e
        return null // FFmpeg lira peut-être ce que le navigateur ne sait pas lire
      })
      if (signal.aborted) return
      if (!echantillons) {
        await analyser({ fichier }, signal)
        return
      }
      if (enLigne && echantillons.length > DUREE_MAX_S * CADENCE + CADENCE / 10) {
        setPhase('repos')
        setTropLong({ echantillons, nom })
        return
      }
      const pret = { ...preparer(echantillons), nom, fichier }
      setSon(pret)
      await analyser(pret, signal)
    } catch (e) {
      echouer(e, signal)
    }
  }

  function garderDebut() {
    const { echantillons, nom } = tropLong
    const signal = commencer('decodage')
    const pret = { ...preparer(echantillons.slice(0, DUREE_MAX_S * CADENCE)), nom }
    setSon(pret)
    analyser(pret, signal)
  }

  async function arreterMicro() {
    const enCours = micro.current
    if (!enCours) return
    micro.current = null
    const prise = await enCours.arreter()
    const extension = prise.type.includes('mp4') ? 'mp4' : prise.type.includes('ogg') ? 'ogg' : 'webm'
    ouvrirFichier(new File([prise], `micro.${extension}`, { type: prise.type }), 'Votre enregistrement')
  }

  async function demarrerMicro() {
    const signal = commencer('micro')
    ondeMicro.current = { temps: 0, enveloppe: null }
    try {
      const prise = await enregistrerMicro(ondeMicro.current, arreterMicro)
      if (signal.aborted) prise.annuler()
      else micro.current = prise
    } catch (e) {
      echouer(e, signal)
    }
  }

  function envoyerLien(evt) {
    evt.preventDefault()
    analyser({ lien: url.trim() }, commencer('analyse'))
  }

  function deposer(evt) {
    evt.preventDefault()
    setSurvol(false)
    const fichier = evt.dataTransfer.files[0]
    if (fichier && direct) ouvrirFichier(fichier)
  }

  function allerA(t) {
    if (!audio.current) return
    audio.current.currentTime = t
    audio.current.play().catch((e) => {
      if (e instanceof ErreurSon) setErreur(e.message)
    })
  }

  const transcription = etapes.transcription
  const segments = transcription.segments
  const analyse = etapes.analyse.resultat
  const courant = segments ? segments.findLastIndex((s) => s.debut_s <= temps + 0.05) : -1
  const mesures = analyse?.mesures ?? (analyse && segments?.length ? mesurer(segments, son?.enveloppe) : null)
  const message = erreur ?? erreurDes(etapes)
  const occupe = phase !== 'repos'
  const invite =
    phase === 'micro' || son || occupe ? null
    : tropLong ? null
    : message || transcription.statut === 'termine' ? null
    : 'Déposez une vidéo ou un son ici'

  return (
    <div
      className={survol ? 'page page--survol' : 'page'}
      onDragOver={(e) => {
        e.preventDefault()
        if (direct) setSurvol(true)
      }}
      onDragLeave={(e) => e.currentTarget.contains(e.relatedTarget) || setSurvol(false)}
      onDrop={deposer}
    >
      <header className="entete">
        <span className="marque">SubSense</span>
        <a href={DEPOT}>Code sur GitHub</a>
      </header>

      <main>
        <div className="accueil">
          <div>
            <h1>Déposez une vidéo, lisez la voix sur la bande.</h1>
            <p>
              SubSense transcrit une courte vidéo, cale chaque phrase sur le son et note en marge les thèmes, le ton et
              le public visé.
            </p>
          </div>
          <div className="actions">
            <label className={direct ? 'bouton' : 'bouton bouton--inactif'}>
              <input
                type="file"
                accept={FORMATS}
                disabled={!direct}
                onChange={(e) => {
                  const [fichier] = e.target.files
                  e.target.value = ''
                  if (fichier) ouvrirFichier(fichier)
                }}
              />
              Choisir une vidéo ou un son
            </label>
            <button
              type="button"
              className="bouton bouton--clair"
              disabled={!direct || phase === 'micro'}
              onClick={demarrerMicro}
            >
              <span className="rond" aria-hidden="true" />
              Parler au micro
            </button>
            <label className="langue">
              Langue parlée :{' '}
              <select value={langue} onChange={(e) => setLangue(e.target.value)}>
                {LANGUES.map(([code, nom]) => <option key={code} value={code}>{nom}</option>)}
              </select>
            </label>
            {!enLigne && (
              <form className="lien" onSubmit={envoyerLien}>
                <label htmlFor="lien">Ou le lien d’une publication Instagram</label>
                <input id="lien" type="url" required placeholder="https://www.instagram.com/reel/…" value={url} onChange={(e) => setUrl(e.target.value)} />
                <button type="submit" className="bouton bouton--clair">Analyser le lien</button>
              </form>
            )}
            {enLigne && direct !== false && (
              <p className="precision">
                2 minutes au plus. L’image reste sur votre appareil : seul le son est envoyé, à Gemini (Google), et
                SubSense n’en garde rien.
              </p>
            )}
            {direct === false && (
              <p className="precision">L’analyse en direct n’est pas disponible pour le moment. Les extraits enregistrés se consultent quand même.</p>
            )}
          </div>
        </div>

        <div className="extraits" role="group" aria-label="Extraits enregistrés">
          <span>Ou un extrait enregistré :</span>
          {EXTRAITS.map(({ id, titre, genre }) => (
            <button key={id} type="button" aria-pressed={extrait?.id === id} title={genre} onClick={() => ouvrirExtrait(id)}>
              {titre}
            </button>
          ))}
        </div>

        <div className={lance ? 'resultat resultat--lance' : 'resultat'} ref={resultat}>
          <Bande
            audio={audio}
            enveloppe={son?.enveloppe}
            segments={segments}
            duree={son?.duree ?? 0}
            direct={phase === 'micro' ? ondeMicro : null}
            invite={invite}
            surTemps={setTemps}
          />
          <div className="transport">
            {phase === 'micro' ? (
              <button type="button" className="bouton bouton--micro" autoFocus onClick={arreterMicro}>
                <span className="carre" aria-hidden="true" />
                Arrêter et analyser
              </button>
            ) : (
              <button
                type="button"
                className="lecture-pause"
                disabled={!son}
                onClick={() => (joue ? audio.current.pause() : allerA(audio.current.ended ? 0 : audio.current.currentTime))}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  {joue ? <path d="M3 2h4v12H3zM9 2h4v12H9z" /> : <path d="M3 1.5v13l11-6.5z" />}
                </svg>
                {joue ? 'Pause' : 'Écouter'}
              </button>
            )}
            {son && <span className="transport__temps">{horloge(temps)} / {horloge(son.duree)}</span>}
            {son && <span className="transport__nom">{son.nom}</span>}
            <p className={occupe ? 'etat etat--occupe' : 'etat'} role="status">
              {message || tropLong ? '' : ligneEtat({ phase, etapes, extrait })}
            </p>
          </div>
          <audio
            ref={audio}
            src={son?.url}
            onPlay={() => setJoue(true)}
            onPause={() => setJoue(false)}
            onEnded={() => setJoue(false)}
          />

        {tropLong && (
          <div className="avis" role="alert">
            <p>
              Ce son dure {horloge(tropLong.echantillons.length / CADENCE)}, et la démo s’arrête à 2 minutes.
            </p>
            <button type="button" className="bouton" onClick={garderDebut}>Garder les 2 premières minutes</button>
          </div>
        )}
        {message && (
          <div className="avis" role="alert">
            <p>{message}</p>
            {enLigne && <button type="button" className="bouton bouton--clair" onClick={() => ouvrirExtrait('phare')}>Voir un extrait enregistré</button>}
          </div>
        )}

        {transcription.texte && (
          <Texte
            transcription={transcription}
            resultat={analyse}
            mesures={mesures}
            courant={joue || temps > 0 ? courant : -1}
            temps={temps}
            enveloppe={son?.enveloppe}
            reference={extrait?.texteLu}
            langue={transcription.langue}
            surChoix={allerA}
          />
        )}

        {transcription.texte === '' && phase === 'repos' && (
          <section className="feuille feuille--vide" aria-label="Aucune parole">
            <p>Personne ne parle dans ce son, ou la voix est couverte par le reste.</p>
            <p>{extrait?.remarque ?? 'Essayez un passage où la voix est au premier plan, ou parlez plus près du micro.'}</p>
          </section>
        )}

        {extrait && phase === 'repos' && (
          <aside className="origine" aria-label="À propos de l’extrait">
            <ul>
              {extrait.sources.map(({ texte, lien }) => <li key={texte}>{lien ? <a href={lien}>{texte}</a> : texte}</li>)}
            </ul>
          </aside>
        )}
        </div>
      </main>

      <footer className="pied">
        <p>
          N’analysez que des sons dont vous avez les droits, avec l’accord des personnes qui parlent. La place des mots
          sur la bande est estimée à partir de celle des phrases.
        </p>
        {enLigne && (
          <p>
            Sur <a href={`${DEPOT}/tree/main/evaluation`}>682 phrases lues au calme</a>, le modèle se trompe sur environ
            4 mots pour 100, en français comme en anglais. Une vidéo bruyante sera plus difficile.
          </p>
        )}
        {enLigne && (
          <p>
            Les liens Instagram ne fonctionnent que dans la <a href={`${DEPOT}#installation`}>version à installer</a>,
            qui peut aussi transcrire sans rien envoyer.
          </p>
        )}
      </footer>
    </div>
  )
}
