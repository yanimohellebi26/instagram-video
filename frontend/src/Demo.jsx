import { useRef, useState } from 'react'
import { EXTRAITS, rejouerExtrait } from './demo.js'
import { appliquerEvenement, etatInitial } from './pipeline.js'
import Resultats from './Resultats.jsx'
import './App.css'

const DEPOT = 'https://github.com/yanimohellebi26/instagram-video'

function Sources({ sources }) {
  return (
    <ul className="extrait__sources">
      {sources.map(({ texte, lien }) => (
        <li key={texte}>{lien ? <a href={lien}>{texte}</a> : texte}</li>
      ))}
    </ul>
  )
}

export default function Demo() {
  const [choisi, setChoisi] = useState(null)
  const [etapes, setEtapes] = useState(() => etatInitial('fichier'))
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState(null)
  const annulation = useRef(null)
  const extrait = EXTRAITS.find((e) => e.id === choisi)

  async function analyser(id) {
    annulation.current?.abort()
    const controleur = new AbortController()
    annulation.current = controleur
    setChoisi(id)
    setEtapes(etatInitial('fichier'))
    setErreur(null)
    setEnCours(true)
    try {
      await rejouerExtrait(id, {
        signal: controleur.signal,
        surEvenement: (e) => setEtapes((courant) => appliquerEvenement(courant, e)),
      })
    } catch (e) {
      if (e.name !== 'AbortError') setErreur(e.message)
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

      <p className="avis">
        <strong>Résultats enregistrés.</strong> Cette page rejoue des exécutions réelles du 22 décembre 2026 (Whisper
        « small » sur processeur, puis Gemini 3.5 Flash), à leur vitesse d'origine. Pour analyser vos propres fichiers,{' '}
        <a href={DEPOT}>installez le projet</a>.
      </p>

      <ul className="extraits">
        {EXTRAITS.map(({ id, titre, genre, sources }) => (
          <li key={id} className={`extrait${id === choisi ? ' extrait--choisi' : ''}`}>
            <h2>{titre}</h2>
            <p className="extrait__genre">{genre}</p>
            <audio controls preload="none" src={`/demo/${id}.mp3`} aria-label={`Écouter : ${titre}`} />
            <button type="button" onClick={() => analyser(id)} disabled={enCours && id === choisi}>
              {enCours && id === choisi ? 'Relecture…' : 'Voir l’analyse'}
            </button>
            <Sources sources={sources} />
          </li>
        ))}
      </ul>

      {erreur && <p className="alerte" role="alert">{erreur}</p>}

      <Resultats source="fichier" etapes={etapes}>
        {extrait?.remarque && <p className="remarque">{extrait.remarque}</p>}
        {extrait?.texteLu && (
          <details className="remarque">
            <summary>Comparer avec le texte lu</summary>
            <p>{extrait.texteLu}</p>
          </details>
        )}
      </Resultats>

      <footer className="pied">
        Voix de synthèse et textes de fiction : aucune personne réelle n'est analysée. Les « traits perçus » décrivent
        l'impression laissée par un discours, pas une personnalité.
      </footer>
    </div>
  )
}
