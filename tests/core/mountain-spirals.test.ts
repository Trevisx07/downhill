import { it } from 'vitest';
import { checkMountain } from './mountain-rules';

it('builds a fair mountain for spirals', () => {
  checkMountain('spirals', 1000);
});
