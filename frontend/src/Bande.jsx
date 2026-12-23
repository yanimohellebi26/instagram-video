import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PAS_PAR_SECONDE, placerMots } from './signal.js'

// Place de la barre de synchro, en part de la largeur : on voit surtout ce qui vient.
const BARRE = 0.3
const REGLE = 26
const ENCRE = '#16181a'
const A_VENIR = '#98a2aa'
const TRAIT = '#cdd4d9'
const GRIS = '#50575e'

const vitesse = () => (window.innerWidth < 640 ? 170 : 240) // pixels par seconde
const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const mouvementReduit = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

function dessiner(toile, { enveloppe, duree, temps, pps }) {
  const largeur = toile.clientWidth
  const hauteur = toile.clientHeight
  const densite = window.devicePixelRatio || 1
  if (toile.width !== Math.round(largeur * densite) || toile.height !== Math.round(hauteur * densite)) {
    toile.width = Math.round(largeur * densite)
    toile.height = Math.round(hauteur * densite)
  }
  const c = toile.getContext('2d')
  if (!c) return
  c.setTransform(densite, 0, 0, densite, 0, 0)
  c.clearRect(0, 0, largeur, hauteur)

  const barre = largeur * BARRE
  const instant = (x) => temps + (x - barre) / pps
  // Règle : un trait par seconde, un petit toutes les demi-secondes.
  c.font = '12px "Schibsted Grotesk Variable", sans-serif'
  for (let d = Math.max(0, Math.ceil(instant(-30) * 2)); d <= Math.min(duree, instant(largeur)) * 2; d++) {
    const x = Math.round(barre + (d / 2 - temps) * pps) + 0.5
    c.strokeStyle = TRAIT
    c.beginPath()
    c.moveTo(x, 0)
    c.lineTo(x, d % 2 ? 6 : REGLE)
    c.stroke()
    if (d % 2 === 0) {
      c.fillStyle = GRIS
      c.fillText(minutes(d / 2), x + 5, 17)
    }
  }

  if (!enveloppe) return
  const haut = REGLE + 6
  const bas = hauteur * 0.6
  const milieu = (haut + bas) / 2
  for (let x = 0; x < largeur; x += 3) {
    const t = instant(x)
    if (t < 0 || t > duree) continue
    const a = Math.floor(t * PAS_PAR_SECONDE)
    const b = Math.max(a + 1, Math.floor(instant(x + 3) * PAS_PAR_SECONDE))
    let niveau = 0
    for (let i = a; i < b; i++) niveau = Math.max(niveau, enveloppe[i] ?? 0)
    const h = Math.max(1, Math.min(1, niveau) ** 0.8 * (bas - haut))
    c.fillStyle = x < barre ? ENCRE : A_VENIR
    c.fillRect(x, milieu - h / 2, 2, h)
  }
}

/** Mot écrit à la main, étiré ou serré selon le temps qu'il dure. */
function Mot({ mot, pps, polices, courant }) {
  const ref = useRef(null)
  const place = Math.max(8, (mot.fin_s - mot.debut_s) * pps - 5)
  useLayoutEffect(() => {
    const naturelle = ref.current.offsetWidth
    if (naturelle) ref.current.style.transform = `scaleX(${Math.min(1.5, Math.max(0.5, place / naturelle))})`
  }, [place, polices])
  return (
    <span ref={ref} className={courant ? 'mot mot--courant' : 'mot'} style={{ left: mot.debut_s * pps }}>
      {mot.texte}
    </span>
  )
}

/**
 * Bande rythmo : le son et le texte défilent sous une barre fixe.
 * `audio` est l'élément lu ; `direct` remplace la lecture pendant un enregistrement au micro.
 */
export default function Bande({ audio, enveloppe, segments, duree, direct, invite, surTemps }) {
  const cadre = useRef(null)
  const toile = useRef(null)
  const piste = useRef(null)
  const glisse = useRef(null)
  const [pps, setPps] = useState(vitesse)
  const [polices, setPolices] = useState(false)
  const [instant, setInstant] = useState(0) // au dixième, pour le mot courant et l'accessibilité

  const mots = useMemo(
    () => (enveloppe && segments ? segments.flatMap((s) => placerMots(s, enveloppe)) : []),
    [segments, enveloppe],
  )

  const peindre = useCallback(() => {
    const enDirect = direct?.current
    const reel = enDirect ? enDirect.temps : (audio.current?.currentTime ?? 0)
    let temps = reel
    // Mouvement réduit : la bande saute de phrase en phrase au lieu de défiler.
    if (!enDirect && !audio.current?.paused && mouvementReduit()) {
      const phrase = segments?.findLast((s) => s.debut_s <= reel + 0.05)
      temps = phrase ? phrase.debut_s : Math.floor(reel / 3) * 3
    }
    const decalage = cadre.current.clientWidth * BARRE - temps * pps
    piste.current.style.transform = `translate3d(${decalage}px, 0, 0)`
    dessiner(toile.current, {
      enveloppe: enDirect ? enDirect.enveloppe : enveloppe,
      duree: enDirect ? enDirect.temps : duree,
      temps,
      pps,
    })
    setInstant(Math.round(reel * 10) / 10)
    if (!enDirect) surTemps?.(reel)
  }, [audio, direct, duree, enveloppe, pps, segments, surTemps])

  useEffect(() => {
    const lecteur = audio.current
    let image
    const boucle = () => {
      peindre()
      if (direct || (lecteur && !lecteur.paused)) image = requestAnimationFrame(boucle)
    }
    const relancer = () => {
      cancelAnimationFrame(image)
      boucle()
    }
    const redimensionner = () => {
      setPps(vitesse())
      relancer()
    }
    relancer()
    const evenements = ['play', 'pause', 'seeking', 'seeked', 'ended', 'loadedmetadata']
    evenements.forEach((e) => lecteur?.addEventListener(e, relancer))
    window.addEventListener('resize', redimensionner)
    return () => {
      cancelAnimationFrame(image)
      evenements.forEach((e) => lecteur?.removeEventListener(e, relancer))
      window.removeEventListener('resize', redimensionner)
    }
  }, [audio, direct, peindre])

  useEffect(() => {
    // Les mots se mesurent une fois l'écriture chargée, sinon l'étirement est faux.
    document.fonts?.load('24px "Playwrite FR Moderne"', 'é').then(() => setPolices(true), () => {})
  }, [])

  const actif = Boolean(enveloppe) && !direct
  const chercher = (t) => {
    if (audio.current) audio.current.currentTime = Math.min(Math.max(0, t), Math.max(0, duree - 0.05))
  }

  function saisir(e) {
    if (!actif || e.button) return
    glisse.current = { x: e.clientX, t: audio.current.currentTime, bouge: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function glisser(e) {
    const g = glisse.current
    if (!g) return
    if (Math.abs(e.clientX - g.x) > 4) g.bouge = true
    if (g.bouge) chercher(g.t - (e.clientX - g.x) / pps)
  }
  function lacher(e) {
    const g = glisse.current
    glisse.current = null
    if (!g || g.bouge) return
    const { left, width } = cadre.current.getBoundingClientRect()
    chercher(audio.current.currentTime + (e.clientX - left - width * BARRE) / pps)
  }
  function clavier(e) {
    const pas = { ArrowLeft: instant - 1, ArrowRight: instant + 1, Home: 0, End: duree }[e.key]
    if (pas === undefined || !actif) return
    e.preventDefault()
    chercher(pas)
  }

  // Seuls les mots proches de la barre sont dans la page.
  const fenetre = Math.floor(instant / 5) * 5
  const visibles = mots.filter((m) => m.fin_s > fenetre - 12 && m.debut_s < fenetre + 20)

  return (
    <div
      ref={cadre}
      className={`bande${actif ? '' : ' bande--fixe'}`}
      role={actif ? 'slider' : undefined}
      tabIndex={actif ? 0 : undefined}
      aria-label={actif ? 'Position dans le son' : undefined}
      aria-valuemin={actif ? 0 : undefined}
      aria-valuemax={actif ? Math.round(duree) : undefined}
      aria-valuenow={actif ? Math.round(instant) : undefined}
      aria-valuetext={actif ? `${minutes(instant)} sur ${minutes(duree)}` : undefined}
      onPointerDown={saisir}
      onPointerMove={glisser}
      onPointerUp={lacher}
      onPointerCancel={() => (glisse.current = null)}
      onKeyDown={clavier}
    >
      <canvas ref={toile} aria-hidden="true" />
      <div ref={piste} className="bande__texte" aria-hidden="true" lang="">
        {visibles.map((m) => (
          <Mot
            key={`${m.debut_s}-${m.texte}`}
            mot={m}
            pps={pps}
            polices={polices}
            courant={instant >= m.debut_s && instant < m.fin_s}
          />
        ))}
      </div>
      {invite && <p className="bande__invite">{invite}</p>}
      <span className="bande__barre" aria-hidden="true" />
    </div>
  )
}
