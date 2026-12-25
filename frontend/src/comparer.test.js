import { expect, it } from 'vitest'
import { comparer } from './comparer.js'

it('ignore la casse et la ponctuation, sépare à l’apostrophe', () => {
  expect(comparer("J'ai vu, là-bas : l’été.", 'j’ai vu là bas l été')).toEqual({ mots: 7, ecarts: [] })
})

it('situe un mot remplacé, oublié ou ajouté', () => {
  expect(comparer('avec ses cousines', 'avec ses cousins').ecarts).toEqual([
    { type: 'remplace', n: 2, lu: 'cousines', ecrit: 'cousins' },
  ])
  expect(comparer('le petit chat dort', 'le chat dort').ecarts).toEqual([{ type: 'oublie', n: 1, lu: 'petit', ecrit: null }])
  expect(comparer('le chat dort', 'le chat noir dort').ecarts).toEqual([{ type: 'ajoute', n: 2, lu: null, ecrit: 'noir' }])
})

it('compte tous les mots quand rien n’est transcrit', () => {
  expect(comparer('un deux trois', '').ecarts).toHaveLength(3)
  expect(comparer('', 'un deux').ecarts.map((e) => e.n)).toEqual([0, 1])
})
