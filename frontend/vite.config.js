import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Un seul fichier .env à la racine du dépôt pour le backend et l'interface.
  // Vite n'expose au navigateur que les variables préfixées par VITE_.
  envDir: '..',
})
