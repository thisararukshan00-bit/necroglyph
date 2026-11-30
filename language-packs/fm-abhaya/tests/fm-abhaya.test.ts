// FM Abhaya pack tests. Requirements 4.12, 10.1, 10.2, 10.3.
// NOTE: golden pairs are synthetic (provenance "synthetic"), so passing them does
// NOT on its own justify marking the pack `verified`.
import { describe, it, expect } from 'vitest';
import {
  loadPackForTests,
  runDeterminismProperty,
  runGoldenTests,
  runOutputBlockProperty,
} from '../../../src/languagePacks/testUtils';

const { pack, pairs } = await loadPackForTests('FM Abhaya');

runGoldenTests(pack, pairs);
runOutputBlockProperty(pack, 1000);
runDeterminismProperty(pack, 1000);

describe('FM Abhaya golden coverage (Req 10.1)', () => {
  it('covers at least 3 distinct Sinhala sub-ranges', () => {
    const ranges: Array<Array<[number, number]>> = [
      [[0x0d85, 0x0d96]],
      [[0x0d9a, 0x0dc6]],
      [[0x0dca, 0x0ddf], [0x0d82, 0x0d83]],
    ];
    const cps = new Set<number>();
    for (const p of pairs) for (const ch of p.unicode) cps.add(ch.codePointAt(0)!);
    const covered = ranges.filter((rs) =>
      [...cps].some((cp) => rs.some(([lo, hi]) => cp >= lo && cp <= hi)),
    ).length;
    expect(covered).toBeGreaterThanOrEqual(3);
  });
});
