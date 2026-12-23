import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/schibsted-grotesk'
import '@fontsource/playwrite-fr-moderne/400.css'
import './index.css'
import App from './App.jsx'

// `npm run build:demo` : version en ligne, qui passe par la fonction `api/analyser.js`.
// Sinon, la page s'adresse au backend installé sur la machine.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App enLigne={import.meta.env.MODE === 'demo'} />
  </StrictMode>,
)
