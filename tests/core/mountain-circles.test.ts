import { it } from 'vitest';
import { checkMountain } from './mountain-rules';

it('builds a fair mountain for circles', () => {
  checkMountain('circles', 5);
});
