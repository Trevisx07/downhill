import { expect, it } from 'vitest';
import { build, createHelper, getRecipe } from './mountain-rules';

it('gives the same mountain with and without a helper', () => {
  const recipe = getRecipe('circles');
  const alone = build(recipe, 2).mountain;
  expect(build(recipe, 2, createHelper(1)).mountain).toEqual(alone);
});
