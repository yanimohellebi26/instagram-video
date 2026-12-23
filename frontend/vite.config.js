import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react-swc'

const VARIABLES = ['VERTEX_API_KEY', 'VERTEX_PROJECT', 'VERTEX_LOCATION', 'GEMINI_MODEL']

// En local, sert `api/analyser.js` comme le fait Vercel (`npm run dev:demo`).
// La clé reste dans le processus de Vite : rien n'est ajouté au code envoyé au navigateur.
function fonctionLocale(mode) {
  const brancher = (serveur) => {
    const env = loadEnv(mode, '..', '')
    for (const nom of VARIABLES) if (env[nom]) process.env[nom] ??= env[nom]
    serveur.middlewares.use('/api/analyser', async (req, res) => {
      const { GET, POST } = await import('./api/analyser.js')
      const requete = new Request(`http://local${req.originalUrl}`, {
        method: req.method,
        headers: { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress },
        ...(req.method === 'POST' && { body: req, duplex: 'half' }),
      })
      const reponse = await (req.method === 'POST' ? POST : GET)(requete)
      res.writeHead(reponse.status, Object.fromEntries(reponse.headers))
      for await (const morceau of reponse.body) res.write(morceau)
      res.end()
    })
  }
  return { name: 'fonction-locale', configureServer: brancher, configurePreviewServer: brancher }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === 'demo' && fonctionLocale(mode)],
  // Un seul fichier .env à la racine du dépôt pour le backend et l'interface.
  // Vite n'expose au navigateur que les variables préfixées par VITE_.
  envDir: '..',
}))
