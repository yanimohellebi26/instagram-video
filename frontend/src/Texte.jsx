// Le texte transcrit, phrase par phrase, avec l'analyse notée en marge des passages.

const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const decimale = (n) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })

/** Notes de l'analyse, chacune avec l'indice de son passage (`null` si le modèle n'en donne pas). */
function notes(resultat) {
  if (!resultat) return []
  const { passages = {} } = resultat
  return [
    ...resultat.themes.map((texte, i) => ({ nom: 'Thème', texte, passage: passages.themes?.[i] ?? null })),
    { nom: 'Ton', texte: resultat.ton, passage: passages.ton ?? null },
    { nom: 'Style', texte: resultat.style_communication, passage: passages.style_communication ?? null },
    { nom: 'Public visé', texte: resultat.public_cible, passage: passages.public_cible ?? null },
    // Version installée seulement : la version en ligne ne renvoie pas ce champ.
    { nom: 'Impression laissée', texte: resultat.traits_percus?.join(', '), passage: null },
  ].filter((n) => n.texte)
}

function Notes({ liste }) {
  if (!liste.length) return null
  return (
    <ul className="notes">
      {liste.map((n) => (
        <li key={n.nom + n.texte}>
          <strong>{n.nom}</strong> {n.texte}
        </li>
      ))}
    </ul>
  )
}

export default function Texte({ transcription, resultat, mesures, courant, langue, surChoix, children }) {
  const toutes = notes(resultat)
  const { segments, texte } = transcription
  const passages = segments ?? [{ texte }]
  const libres = toutes.filter((n) => n.passage === null)

  return (
    <section className="lecture" aria-label="Transcription et analyse">
      {resultat?.resume && <p className="resume">{resultat.resume}</p>}
      {mesures && (
        <p className="mesures">
          {mesures.mots_par_minute} mots par minute. Plus longue pause : {decimale(mesures.plus_longue_pause_s)}{'\u00a0'}s.
        </p>
      )}
      <ol className="passages">
        {passages.map((s, i) => (
          <li key={i} className={i === courant ? 'passage passage--courant' : 'passage'}>
            {segments ? (
              <button type="button" onClick={() => surChoix(s.debut_s)} aria-current={i === courant || undefined}>
                <span className="passage__temps">{minutes(s.debut_s)}</span>
                <span lang={langue ?? undefined}>{s.texte}</span>
              </button>
            ) : (
              <p lang={langue ?? undefined}>{s.texte}</p>
            )}
            <Notes liste={toutes.filter((n) => n.passage === i)} />
          </li>
        ))}
        {libres.length > 0 && (
          <li className="passage passage--ensemble">
            <p>Sur l’ensemble</p>
            <Notes liste={libres} />
          </li>
        )}
      </ol>
      {children}
    </section>
  )
}
