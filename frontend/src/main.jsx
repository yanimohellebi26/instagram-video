import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import Demo from './Demo.jsx'

// `npm run build:demo` : page publique en relecture, sans backend.
const Page = import.meta.env.MODE === 'demo' ? Demo : App

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Page />
  </StrictMode>,
)
