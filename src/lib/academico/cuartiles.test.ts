import { describe, expect, it } from 'vitest';
import { cuartiles } from './reporteGrafico';

describe('cuartiles', () => {
  it('interpola y no depende del orden', () => {
    expect(cuartiles([100, 60, 80, 70, 90])).toEqual([60, 70, 80, 90, 100]);
    expect(cuartiles([50, 60])).toEqual([50, 52.5, 55, 57.5, 60]);
    expect(cuartiles([70])).toEqual([70, 70, 70, 70, 70]);
    expect(cuartiles([])).toBeNull();
  });
});
