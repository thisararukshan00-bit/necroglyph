// Feature: necroglyph, Property 7: Converter determinism
// Validates: Requirements 4.9
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as fc from 'fast-check';
import { convert } from './converter';
import { createLoader } from '../languagePacks/loader';
import type { LanguagePack } from '../languagePacks/types';

const syntheticPack: LanguagePack = {
  encodingName: 'synthetic-test',
  displayName: 'Synthetic Test',
  language: 'Sinhala',
  script: 'Sinhala',
  verificationStatus: 'beta',
  version: { major: 1, minor: 0, patch: 0 },
  sourceReference: 'synthetic',
  mappings: {
    rules: [
      { legacy: 'ÅÆ', unicode: 'ෛ' },
      { legacy: 'qq', unicode: 'ක' },
    ],
    combos: [
      { legacy: 'fl', unicode: 'කා' },
      { legacy: 'ñÿ', unicode: 'ඩ' },
    ],
    singles: [
      { legacy: 'a', unicode: 'අ' },
      { legacy: 'f', unicode: 'ක' },
      { legacy: 'é', unicode: 'එ' },
      { legacy: 'ÿ', unicode: 'ං' },
    ],
  },
  postProcess: (s) => s,
  signature: { distinctiveChars: [0xe9], distinctiveBigrams: ['fl'] },
  expectedUnicodeBlocks: [{ start: 0x0d80, end: 0x0dff }],
};

let fmAbhaya: LanguagePack;

beforeAll(async () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const registry = await createLoader().loadAll();
    const p = registry.getByName('fm-abhaya') ?? registry.getAll()[0];
    if (!p) throw new Error('FM Abhaya pack not loaded');
    fmAbhaya = p;
  } finally {
    spy.mockRestore();
  }
});

const latin1 = fc
  .array(fc.integer({ min: 0x20, max: 0xff }), { maxLength: 200 })
  .map((cps) => String.fromCharCode(...cps));

function inputArb(pack: () => LanguagePack): fc.Arbitrary<string> {
  const keys = fc.constantFrom(
    ...[...pack().mappings.rules, ...pack().mappings.combos, ...pack().mappings.singles].map((r) => r.legacy),
  );
  return fc.oneof(
    fc.string(),
    fc.fullUnicodeString(),
    latin1,
    fc.array(keys, { maxLength: 60 }).map((a) => a.join('')),
  );
}

const snapshot = (p: LanguagePack) => structuredClone(p.mappings);

describe('Property 7: Converter determinism', () => {
  const cases: Array<[string, () => LanguagePack]> = [
    ['FM Abhaya', () => fmAbhaya],
    ['synthetic', () => syntheticPack],
  ];

  for (const [name, getPack] of cases) {
    describe(name, () => {
      // keys arbitrary needs the pack at construction time, so build lazily
      const arb = (): fc.Arbitrary<string> => inputArb(getPack);

      it('repeated calls give deeply equal results', () => {
        fc.assert(
          fc.property(arb(), (input) => {
            const pack = getPack();
            const a = convert(input, pack);
            const b = convert(input, pack);
            const c = convert(input, pack);
            expect(b).toEqual(a);
            expect(c).toEqual(a);
            expect(b.unicodeOutput).toBe(a.unicodeOutput);
            expect(c.unicodeOutput).toBe(a.unicodeOutput);
          }),
          { numRuns: 1000 },
        );
      });

      it('interleaved calls with another input do not change the result', () => {
        fc.assert(
          fc.property(arb(), arb(), (input, other) => {
            const pack = getPack();
            const first = convert(input, pack);
            convert(other, pack);
            const second = convert(input, pack);
            expect(second).toEqual(first);
            expect(second.unicodeOutput).toBe(first.unicodeOutput);
          }),
          { numRuns: 1000 },
        );
      });

      it('pack mappings are unchanged after calls', () => {
        fc.assert(
          fc.property(arb(), (input) => {
            const pack = getPack();
            const before = snapshot(pack);
            convert(input, pack);
            convert(input, pack);
            expect(pack.mappings).toEqual(before);
          }),
          { numRuns: 1000 },
        );
      });
    });
  }
});
