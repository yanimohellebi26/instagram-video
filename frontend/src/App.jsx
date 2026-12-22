import { useRef, useState } from 'react'
import { appliquerEvenement, etapesPour, etatInitial, lancerAnalyse } from './pipeline.js'
import './App.css'

const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')

const FORMATS = '.mp4,.mov,.webm,.mkv,.m4a,.mp3,.wav,.ogg,.opus,.flac,.aac'

const LANGUES = [
  ['auto', 'Détection automatique'],
  ['fr', 'Français'],
  ['en', 'Anglais'],
  ['es', 'Espagnol'],
  ['de', 'Allemand'],
  ['it', 'Italien'],
  ['pt', 'Portugais'],
  ['ar', 'Arabe'],
]

const STATUTS = {
  attente: { icone: '○', texte: 'En attente' },
  en_cours: { icone: '◌', texte: 'En cours…' },
  termine: { icone: '✓', texte: 'Terminé' },
  ignoree: { icone: '–', texte: 'Ignorée' },
  erreur: { icone: '✕', texte: 'Erreur' },
}

function formaterTaille(octets) {
  if (octets == null) return null
  return octets > 1024 * 1024 ? `${(octets / 1024 / 1024).toFixed(1)} Mo` : `${Math.round(octets / 1024)} Ko`
}

function Etape({ libelle, etat }) {
  const statut = STATUTS[etat.statut] ?? STATUTS.attente
  const precision = etat.message ?? formaterTaille(etat.taille_octets) ?? etat.modele
  return (
    <li className={`etape etape--${etat.statut}`}>
      <span className="etape__icone" aria-hidden="true">{statut.icone}</span>
      <span className="etape__libelle">{libelle}</span>
      <span className="etape__statut">{statut.texte}</span>
      {precision && <span className="etape__detail">{precision}</span>}
    </li>
  )
}

function Analyse({ resultat }) {
  return (
    <div className="analyse">
      <section className="carte carte--large">
        <h3>Résumé</h3>
        <p>{resultat.resume || '—'}</p>
      </section>
      <section className="carte">
        <h3>Thèmes</h3>
        <ul className="pastilles">
          {resultat.themes.map((theme) => <li key={theme}>{theme}</li>)}
        </ul>
      </section>
      <section className="carte">
        <h3>Traits perçus dans le discours</h3>
        <ul className="pastilles pastilles--accent">
          {resultat.traits_percus.map((trait) => <li key={trait}>{trait}</li>)}
        </ul>
      </section>
      <section className="carte">
        <h3>Ton</h3>
        <p>{resultat.ton || '—'}</p>
      </section>
      <section className="carte">
        <h3>Public visé</h3>
        <p>{resultat.public_cible || '—'}</p>
      </section>
      <section className="carte carte--large">
        <h3>Style de communication</h3>
        <p>{resultat.style_communication || '—'}</p>
      </section>
    </div>
  )
}

function Resultats({ source, etapes }) {
  const demarre = Object.values(etapes).some((e) => e.statut !== 'attente')
  const transcription = etapes.transcription.texte
  const analyse = etapes.analyse.resultat
  return (
    <>
      {demarre && (
        <ol className="etapes" aria-live="polite">
          {etapesPour(source).map(({ id, libelle }) => <Etape key={id} libelle={libelle} etat={etapes[id]} />)}
        </ol>
      )}

      {transcription != null && (
        <section className="bloc">
          <h2>Transcription</h2>
          <blockquote className="transcription">{transcription || '(aucune parole détectée)'}</blockquote>
        </section>
      )}

      {analyse && (
        <section className="bloc">
          <h2>Analyse</h2>
          <Analyse resultat={analyse} />
        </section>
      )}
    </>
  )
}

export default function App() {
  const [source, setSource] = useState('fichier')
  const [fichier, setFichier] = useState(null)
  const [url, setUrl] = useState('')
  const [langue, setLangue] = useState('auto')
  const [etapes, setEtapes] = useState(() => etatInitial('fichier'))
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState(null)
  const annulation = useRef(null)

  function choisirSource(nouvelle) {
    annulation.current?.abort()
    setSource(nouvelle)
    setEtapes(etatInitial(nouvelle))
    setErreur(null)
    setEnCours(false)
  }

  async function soumettre(evt) {
    evt.preventDefault()
    annulation.current?.abort()
    const controleur = new AbortController()
    annulation.current = controleur
    setEtapes(etatInitial(source))
    setErreur(null)
    setEnCours(true)
    try {
      await lancerAnalyse({
        apiUrl: API_URL,
        ...(source === 'fichier' ? { fichier } : { url: url.trim() }),
        langue,
        signal: controleur.signal,
        surEvenement: (e) => setEtapes((courant) => appliquerEvenement(courant, e)),
      })
    } catch (e) {
      if (e.name !== 'AbortError') {
        setErreur(e instanceof TypeError ? `API injoignable (${API_URL}). Le backend est-il lancé ?` : e.message)
      }
    } finally {
      if (annulation.current === controleur) setEnCours(false)
    }
  }

  return (
    <div className="page">
      <header className="entete">
        <h1>SubSense</h1>
        <p>Transcription et analyse du discours d'une courte vidéo.</p>
      </header>

      <form className="formulaire" onSubmit={soumettre}>
        <fieldset className="sources">
          <legend>Source</legend>
          {[['fichier', 'Fichier local'], ['lien', 'Lien Instagram']].map(([id, nom]) => (
            <label key={id}>
              <input type="radio" name="source" checked={source === id} onChange={() => choisirSource(id)} />
              {nom}
            </label>
          ))}
        </fieldset>
        {source === 'fichier' ? (
          <label className="champ champ--url">
            <span>Vidéo ou audio (200 Mo au plus)</span>
            <input
              key="fichier"
              type="file"
              required
              accept={FORMATS}
              onChange={(e) => setFichier(e.target.files[0] ?? null)}
            />
          </label>
        ) : (
          <label className="champ champ--url">
            <span>Lien de la publication</span>
            <input
              key="lien"
              type="url"
              required
              placeholder="https://www.instagram.com/reel/…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
        )}
        <label className="champ">
          <span>Langue parlée</span>
          <select value={langue} onChange={(e) => setLangue(e.target.value)}>
            {LANGUES.map(([code, nom]) => <option key={code} value={code}>{nom}</option>)}
          </select>
        </label>
        <button type="submit" disabled={enCours}>{enCours ? 'Analyse…' : 'Analyser'}</button>
      </form>

      {erreur && <p className="alerte" role="alert">{erreur}</p>}

      <Resultats source={source} etapes={etapes} />

      <footer className="pied">
        N'analysez que des vidéos dont vous détenez les droits ou avec l'accord des personnes filmées :
        le téléchargement automatisé peut enfreindre les conditions d'utilisation d'Instagram.
      </footer>
    </div>
  )
}
