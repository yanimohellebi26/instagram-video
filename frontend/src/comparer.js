// Compare une transcription à un texte de référence, mot à mot. Même règle que
// `evaluation/evaluer_transcription.py` : minuscules, sans ponctuation, l'apostrophe
// sépare deux mots.

/** Mots d'un texte, sans ponctuation. */
export function motsDe(texte) {
  return texte.normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []
}

/**
 * Alignement de coût minimal entre les deux suites de mots.
 * Rend les écarts `{ type, n, lu, ecrit }`, `n` étant le rang du mot écrit concerné
 * (pour un mot oublié, celui du mot qui le suit), et le nombre de mots de la référence.
 */
export function comparer(reference, texte) {
  const lus = motsDe(reference)
  const ecrits = motsDe(texte)
  const change = (i, j) => (lus[i - 1].toLowerCase() === ecrits[j - 1].toLowerCase() ? 0 : 1)
  const cout = lus.reduce(
    (lignes, _, k) => {
      const i = k + 1
      const ligne = [i]
      for (let j = 1; j <= ecrits.length; j++) {
        ligne.push(Math.min(lignes[k][j - 1] + change(i, j), lignes[k][j] + 1, ligne[j - 1] + 1))
      }
      return [...lignes, ligne]
    },
    [Array.from({ length: ecrits.length + 1 }, (_, j) => j)],
  )

  const ecarts = []
  let i = lus.length
  let j = ecrits.length
  while (i || j) {
    if (i && j && cout[i][j] === cout[i - 1][j - 1] + change(i, j)) {
      if (change(i, j)) ecarts.unshift({ type: 'remplace', n: j - 1, lu: lus[i - 1], ecrit: ecrits[j - 1] })
      i--
      j--
    } else if (i && cout[i][j] === cout[i - 1][j] + 1) {
      ecarts.unshift({ type: 'oublie', n: j, lu: lus[i - 1], ecrit: null })
      i--
    } else {
      ecarts.unshift({ type: 'ajoute', n: j - 1, lu: null, ecrit: ecrits[j - 1] })
      j--
    }
  }
  return { mots: lus.length, ecarts }
}
