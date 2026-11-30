import { describe, it, expect } from 'vitest';
import {
  isAllowedOutputCodePoint,
  loadPackForTests,
  runDeterminismProperty,
  runGoldenTests,
  runOutputBlockProperty,
} from './testUtils';

const { pack, pairs } = await loadPackForTests('FM Abhaya');

runGoldenTests(pack, pairs);
runOutputBlockProperty(pack, 1000);
runDeterminismProperty(pack, 1000);

describe('isAllowedOutputCodePoint', () => {
  it('allows Sinhala, ZWJ and ASCII', () => {
    expect(isAllowedOutputCodePoint(0x0d9a, pack)).toBe(true);
    expect(isAllowedOutputCodePoint(0x200d, pack)).toBe(true);
    expect(isAllowedOutputCodePoint(0x41, pack)).toBe(true);
  });
  it('rejects U+00E9', () => {
    expect(isAllowedOutputCodePoint(0xe9, pack)).toBe(false);
  });
});
