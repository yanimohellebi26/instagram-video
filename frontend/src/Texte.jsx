// La feuille de résultat : chaque phrase avec le morceau de son dont elle vient, son
// débit, les mots mal compris quand le texte d'origine est connu, et les notes.
import { useMemo } from 'react'
import { comparer, motsDe } from './comparer.js'
import { PAS_PAR_SECONDE, compterMots } from './signal.js'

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

const TRAITS = 84 // pour la phrase la plus longue

/** Morceau d'onde d'une phrase. L'échelle de temps est la même pour toutes : une phrase longue tient plus de place. */
function Onde({ enveloppe, debut, fin, longueur, avance }) {
  const trait = useMemo(() => {
    const pas = Math.max(1, Math.round((longueur * PAS_PAR_SECONDE) / TRAITS)) // tranches de 20 ms par trait
    const premier = Math.floor(debut * PAS_PAR_SECONDE)
    const nombre = Math.max(1, Math.round(((fin - debut) * PAS_PAR_SECONDE) / pas))
    let d = ''
    for (let n = 0; n < nombre; n++) {
      let niveau = 0
      for (let i = 0; i < pas; i++) niveau = Math.max(niveau, enveloppe[premier + n * pas + i] ?? 0)
      const h = Math.max(0.8, Math.min(1, niveau) ** 0.8 * 15)
      d += `M${n + 0.5} ${(16 - h).toFixed(1)}V${(16 + h).toFixed(1)}`
    }
    return { d, nombre }
  }, [enveloppe, debut, fin, longueur])

  const vue = { viewBox: `0 0 ${trait.nombre} 32`, preserveAspectRatio: 'none' }
  return (
    <span className="onde" style={{ width: `${((fin - debut) / longueur) * 100}%` }} aria-hidden="true">
      <svg {...vue}><path d={trait.d} /></svg>
      {avance > 0 && (
        <svg {...vue} className="onde__lue" style={{ clipPath: `inset(0 ${(1 - avance) * 100}% 0 0)` }}>
          <path d={trait.d} />
        </svg>
      )}
    </span>
  )
}

/** Texte d'une phrase ; un mot mal compris est souligné et suivi du mot vraiment lu. */
function Phrase({ texte, ecarts, premierMot }) {
  if (!ecarts.length) return texte
  let rang = premierMot
  return texte.split(/([\p{L}\p{N}]+)/u).map((bout, i) => {
    if (i % 2 === 0) return bout
    const n = rang++
    const ici = ecarts.filter((e) => e.n === n)
    if (!ici.length) return bout
    const oublies = ici.filter((e) => e.type === 'oublie').map((e) => e.lu).join(' ')
    const autre = ici.find((e) => e.type !== 'oublie')
    return (
      <span key={i}>
        {oublies && <ins>{oublies} </ins>}
        {autre ? <del>{bout}</del> : bout}
        {autre?.lu && <ins> {autre.lu}</ins>}
      </span>
    )
  })
}

function Chiffre({ valeur, unite, children }) {
  return (
    <div className="chiffre">
      <dt>{children}</dt>
      <dd>{valeur}{unite && <small>{'\u00a0'}{unite}</small>}</dd>
    </div>
  )
}

export default function Texte({ transcription, resultat, mesures, temps, courant, langue, enveloppe, reference, surChoix }) {
  const { segments, texte } = transcription
  const passages = useMemo(() => segments ?? [{ texte }], [segments, texte])
  const toutes = notes(resultat)
  const libres = toutes.filter((n) => n.passage === null)
  const longueur = segments ? Math.max(...segments.map((s) => s.fin_s - s.debut_s)) : 1

  const justesse = useMemo(() => (reference ? comparer(reference, texte) : null), [reference, texte])
  // Rang du premier mot de chaque phrase dans le texte entier, pour y replacer les écarts.
  const rangs = useMemo(() => {
    const total = [0]
    for (const s of passages) total.push(total.at(-1) + motsDe(s.texte).length)
    return total
  }, [passages])
  const ecartsDe = (i) =>
    justesse?.ecarts.filter((e) => e.n >= rangs[i] && (e.n < rangs[i + 1] || i === passages.length - 1)) ?? []

  return (
    <section className="feuille" aria-label="Transcription et analyse">
      {/* Rien à résumer tant que l'analyse n'est pas arrivée, ou si elle a été ignorée. */}
      {(resultat || justesse) && <div className="feuille__tete">
        <p className="resume">{resultat?.resume}</p>
        <dl className="chiffres">
          {justesse && (
            <Chiffre valeur={justesse.ecarts.length} unite={`sur ${justesse.mots}`}>
              {justesse.ecarts.length === 1 ? 'Mot mal compris' : 'Mots mal compris'}
            </Chiffre>
          )}
          {mesures && <Chiffre valeur={mesures.mots_par_minute} unite="mots/min">Débit moyen</Chiffre>}
          {mesures && <Chiffre valeur={decimale(mesures.plus_longue_pause_s)} unite="s">Plus longue pause</Chiffre>}
        </dl>
      </div>}
      <ol className="passages">
        {passages.map((s, i) => {
          const duree = s.fin_s - s.debut_s
          const contenu = <Phrase texte={s.texte} ecarts={ecartsDe(i)} premierMot={rangs[i]} />
          return (
            <li key={i} className={i === courant ? 'passage passage--courant' : 'passage'}>
              {segments ? (
                <button type="button" onClick={() => surChoix(s.debut_s)} aria-current={i === courant || undefined}>
                  <span className="passage__temps">{minutes(s.debut_s)}</span>
                  {enveloppe && (
                    <span className="passage__son">
                      <Onde
                        enveloppe={enveloppe}
                        debut={s.debut_s}
                        fin={s.fin_s}
                        longueur={longueur}
                        avance={i === courant ? Math.min(1, Math.max(0, (temps - s.debut_s) / duree)) : 0}
                      />
                      {duree >= 1 && (
                        <span className="passage__debit">
                          {Math.round(compterMots(s.texte) / (duree / 60))} mots/min
                        </span>
                      )}
                    </span>
                  )}
                  <span className="passage__texte" lang={langue ?? undefined}>{contenu}</span>
                </button>
              ) : (
                <p lang={langue ?? undefined}>{contenu}</p>
              )}
              <Notes liste={toutes.filter((n) => n.passage === i)} />
            </li>
          )
        })}
        {libres.length > 0 && (
          <li className="passage passage--ensemble">
            <p>Sur l’ensemble</p>
            <Notes liste={libres} />
          </li>
        )}
      </ol>
    </section>
  )
}
