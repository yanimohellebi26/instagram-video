// Logique du pipeline côté interface : lecture du flux NDJSON renvoyé par
// le backend (`/analyser`, `/analyser-fichier`) ou par la fonction en ligne
// (`/api/analyser`), et mise à jour de l'état des étapes. Sans dépendance à React,
// pour pouvoir être testée seule.

// La première étape dépend de la source : un lien se télécharge, un fichier s'importe.
export const PREMIERE_ETAPE = {
  lien: { id: 'telechargement', libelle: 'Téléchargement de la vidéo' },
  fichier: { id: 'import', libelle: 'Import du fichier' },
}

const ETAPES_COMMUNES = [
  { id: 'audio', libelle: 'Extraction audio (FFmpeg)' },
  { id: 'transcription', libelle: 'Transcription' },
  { id: 'analyse', libelle: 'Analyse du contenu' },
]

export function etapesPour(source) {
  return [PREMIERE_ETAPE[source], ...ETAPES_COMMUNES]
}

export function etatInitial(source = 'lien') {
  return Object.fromEntries(etapesPour(source).map(({ id }) => [id, { statut: 'attente' }]))
}

// Applique un événement `{etape, statut, ...}` à l'état des étapes.
export function appliquerEvenement(etat, evenement) {
  const { etape, statut, ...details } = evenement
  if (!(etape in etat)) return etat
  return { ...etat, [etape]: { statut, ...details } }
}

// Découpe un tampon de texte en lignes JSON complètes ; renvoie les
// événements décodés et le reste (ligne incomplète) à garder pour la suite.
export function decouperNdjson(tampon) {
  const lignes = tampon.split('\n')
  const reste = lignes.pop()
  const evenements = lignes.filter((ligne) => ligne.trim()).map((ligne) => JSON.parse(ligne))
  return { evenements, reste }
}

// Message lisible à partir d'une réponse d'erreur de FastAPI.
export function messageErreurHttp(statut, corps) {
  const detail = corps?.detail
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => String(d.msg ?? '').replace(/^Value error, /, '')).join(' ; ')
  }
  if (typeof detail === 'string') return detail
  // Le pare-feu de l'hébergeur répond sans détail.
  if (statut === 429) return 'Trop de demandes en peu de temps. Réessayez dans quelques minutes.'
  return `Erreur HTTP ${statut}`
}

function requete({ url, fichier, langue }) {
  if (!fichier) {
    return ['/analyser', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, langue }) }]
  }
  const corps = new FormData()
  corps.append('fichier', fichier)
  corps.append('langue', langue)
  return ['/analyser-fichier', { body: corps }]
}

/** Lit une réponse NDJSON et appelle `surEvenement` à chaque ligne ; lève une erreur lisible si l'API a refusé. */
async function lireFlux(reponse, surEvenement) {
  if (!reponse.ok) {
    const corps = await reponse.json().catch(() => null)
    throw new Error(messageErreurHttp(reponse.status, corps))
  }
  const lecteur = reponse.body.getReader()
  const decodeur = new TextDecoder()
  let tampon = ''
  for (;;) {
    const { value, done } = await lecteur.read()
    tampon += decodeur.decode(value ?? new Uint8Array(), { stream: !done })
    const { evenements, reste } = decouperNdjson(done ? `${tampon}\n` : tampon)
    evenements.forEach(surEvenement)
    tampon = reste
    if (done) break
  }
}

// Version installée : envoie un lien ou un fichier au backend.
export async function lancerAnalyse({ apiUrl, url, fichier, langue, surEvenement, signal }) {
  const [chemin, options] = requete({ url, fichier, langue })
  await lireFlux(await fetch(`${apiUrl}${chemin}`, { method: 'POST', signal, ...options }), surEvenement)
}

// Version en ligne : envoie le son déjà converti en WAV à la fonction `api/analyser.js`.
export async function lancerEnLigne({ wav, langue, surEvenement, signal }) {
  const reponse = await fetch(`/api/analyser?langue=${langue}`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'audio/wav' },
    body: wav,
  })
  await lireFlux(reponse, surEvenement)
}

/** Vrai si la fonction répond et dispose d'une clé. */
export async function directDisponible() {
  try {
    const reponse = await fetch('/api/analyser')
    return reponse.ok && (await reponse.json()).en_direct === true
  } catch {
    return false
  }
}
