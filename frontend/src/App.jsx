import { useRef, useState } from 'react'
import { appliquerEvenement, etatInitial, lancerAnalyse } from './pipeline.js'
import Resultats from './Resultats.jsx'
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
