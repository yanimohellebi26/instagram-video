// Passe les extraits de la démo dans la fonction `api/analyser.js` et enregistre le
// résultat, que la page montre sans appeler le modèle.
//   node frontend/scripts/enregistrer.mjs [identifiant…]
// La clé vient du .env à la racine du dépôt ; FFmpeg est pris dans le PATH, ou dans FFMPEG_BIN.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { POST } from '../api/analyser.js'

process.loadEnvFile(new URL('../../.env', import.meta.url))

const LANGUES = { phare: 'fr', renard: 'en', musique: 'auto' }
const demandes = process.argv.slice(2)

for (const [id, langue] of Object.entries(LANGUES)) {
  if (demandes.length && !demandes.includes(id)) continue
  const dossier = new URL('../public/demo/', import.meta.url)
  const wav = execFileSync(
    process.env.FFMPEG_BIN || 'ffmpeg',
    ['-v', 'error', '-i', new URL(`${id}.mp3`, dossier).pathname, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 'wav', '-'],
    { maxBuffer: 16 * 1024 * 1024 },
  )
  const debut = performance.now()
  const reponse = await POST(
    new Request(`http://local/api/analyser?langue=${langue}`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: wav,
    }),
  )
  const lignes = (await reponse.text()).trim().split('\n').map((l) => JSON.parse(l))
  const duree = Math.round(performance.now() - debut)
  if (!reponse.ok || lignes.some((l) => l.statut === 'erreur')) {
    console.error(id, reponse.status, lignes)
    process.exit(1)
  }
  writeFileSync(new URL(`${id}.ndjson`, dossier), `${lignes.map((l) => JSON.stringify(l)).join('\n')}\n`)
  console.log(`${id} : ${duree} ms`)
  console.log(JSON.stringify(lignes, null, 1))
}
