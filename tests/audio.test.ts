import { expect, it } from 'vitest';
import { chainStep, stepHz } from '../src/audio';

it('ketju nousee asteikkoa ja jää sitten miellyttävälle alueelle', () => {
  const hz = Array.from({ length: 200 }, (_, n) => stepHz(chainStep(n)));
  for (let n = 1; n <= 13; n++) expect(hz[n]).toBeGreaterThan(hz[n - 1]);
  expect(Math.max(...hz)).toBeLessThan(2000);
  for (let n = 14; n < 200; n++) {
    expect(hz[n]).not.toBe(hz[n - 1]);
    expect(hz[n]).toBeGreaterThan(700);
  }
});
