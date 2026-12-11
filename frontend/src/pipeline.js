// Logique du pipeline côté interface : lecture du flux NDJSON renvoyé par
// `POST /analyser` et mise à jour de l'état des étapes. Sans dépendance à
// React, pour pouvoir être testée seule.

export const ETAPES = [
  { id: 'telechargement', libelle: 'Téléchargement de la vidéo' },
  { id: 'audio', libelle: 'Extraction audio (FFmpeg)' },
  { id: 'transcription', libelle: 'Transcription' },
  { id: 'analyse', libelle: 'Analyse du contenu' },
]

export function etatInitial() {
  return Object.fromEntries(ETAPES.map(({ id }) => [id, { statut: 'attente' }]))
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
  return `Erreur HTTP ${statut}`
}

// Envoie la demande d'analyse et appelle `surEvenement` à chaque ligne reçue.
export async function lancerAnalyse({ apiUrl, url, langue, surEvenement, signal }) {
  const reponse = await fetch(`${apiUrl}/analyser`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, langue }),
    signal,
  })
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
