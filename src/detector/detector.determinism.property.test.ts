// Feature: necroglyph, Property 2: Detector determinism
// Validates: Requirements 3.7
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as fc from 'fast-check';
import { detect, scorePack } from './detector';
import {
  createLoader,
  createRegistryFromPacks,
  type LanguagePackRegistry,
} from '../languagePacks/loader';
import type { LanguagePack } from '../languagePacks/types';

const RUNS = { numRuns: 1000 };

// ---- generators (local helpers) ----

const sigChars = [
  ...Array.from({ length: 0xff - 0xa1 + 1 }, (_, i) => 0xa1 + i),
  0x25,
  0x3c,
  0x3e,
];
const sigCharArb = fc.constantFrom(...sigChars);
const bigramArb = fc
  .tuple(sigCharArb, sigCharArb)
  .map(([a, b]) => String.fromCodePoint(a, b));

const packArb = (name: string): fc.Arbitrary<LanguagePack> =>
  fc
    .record({
      chars: fc.array(sigCharArb, { maxLength: 30 }),
      bigrams: fc.array(bigramArb, { maxLength: 5 }),
      legacy: fc.array(sigCharArb, { maxLength: 3 }),
    })
    .map(({ chars, bigrams, legacy }) => ({
      encodingName: name,
      displayName: `Display ${name}`,
      language: 'Test',
      script: 'Test',
      verificationStatus: 'beta' as const,
      version: { major: 1, minor: 0, patch: 0 },
      sourceReference: '',
      mappings: {
        rules: [],
        singles: legacy.map((c) => ({ legacy: String.fromCodePoint(c), unicode: 'x' })),
        combos: [],
      },
      postProcess: (s: string) => s,
      signature: { distinctiveChars: chars, distinctiveBigrams: bigrams },
      expectedUnicodeBlocks: [],
    }));

const packsArb: fc.Arbitrary<LanguagePack[]> = fc
  .integer({ min: 2, max: 8 })
  .chain((n) =>
    fc.tuple(...Array.from({ length: n }, (_, i) => packArb(`enc-${i}`))),
  );

const latin1Char = fc.integer({ min: 0x20, max: 0xff }).map((c) => String.fromCharCode(c));
const latin1Arb = fc
  .array(fc.oneof(latin1Char, fc.string({ minLength: 1, maxLength: 3 })), {
    minLength: 1,
    maxLength: 60,
  })
  .map((a) => a.join(''))
  .filter((s) => s.length > 0);

const inputArb = fc.oneof(
  fc.fullUnicodeString({ minLength: 1 }),
  fc.string({ minLength: 1 }),
  latin1Arb,
);
const hintArb = fc.option(fc.oneof(fc.string(), fc.constantFrom('enc-0', ' ENC-1 ', 'FM-Abhaya')), {
  nil: undefined,
});

function snapshot(reg: LanguagePackRegistry): string {
  return JSON.stringify(
    reg.getAll().map((p) => ({
      name: p.encodingName,
      display: p.displayName,
      version: p.version,
      signature: p.signature,
      mappings: p.mappings,
    })),
  );
}

describe('Property 2: Detector determinism (synthetic registries)', () => {
  it('repeated detect calls give deeply equal results', () => {
    fc.assert(
      fc.property(packsArb, inputArb, hintArb, (packs, input, hint) => {
        const reg = createRegistryFromPacks(packs);
        const a = detect(input, reg, hint);
        const b = detect(input, reg, hint);
        const c = detect(input, reg, hint);
        expect(b).toEqual(a);
        expect(c).toEqual(a);
      }),
      RUNS,
    );
  });

  it('result is independent of registry pack order', () => {
    fc.assert(
      fc.property(
        packsArb.chain((packs) =>
          fc.tuple(
            fc.constant(packs),
            fc.shuffledSubarray(packs, { minLength: packs.length, maxLength: packs.length }),
          ),
        ),
        inputArb,
        hintArb,
        ([packs, shuffled], input, hint) => {
          const x = detect(input, createRegistryFromPacks(packs), hint);
          const y = detect(input, createRegistryFromPacks(shuffled), hint);
          const z = detect(input, createRegistryFromPacks([...packs].reverse()), hint);
          expect(y).toEqual(x);
          expect(z).toEqual(x);
        },
      ),
      RUNS,
    );
  });

  it('detect and scorePack are pure (no mutation, stable scores)', () => {
    fc.assert(
      fc.property(packsArb, inputArb, hintArb, (packs, input, hint) => {
        const reg = createRegistryFromPacks(packs);
        const before = snapshot(reg);
        const inputCopy = input.slice();
        const s1 = packs.map((p) => scorePack(input, p, hint));
        detect(input, reg, hint);
        const s2 = packs.map((p) => scorePack(input, p, hint));
        detect(input, reg, hint);
        expect(snapshot(reg)).toBe(before);
        expect(input).toBe(inputCopy);
        s1.forEach((s, i) => expect(s2[i]).toBe(s));
      }),
      RUNS,
    );
  });
});

describe('Property 2: Detector determinism (real registry)', () => {
  let registry: LanguagePackRegistry;

  beforeAll(async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      registry = await createLoader().loadAll();
    } finally {
      spy.mockRestore();
    }
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('repeated detect calls give deeply equal results', () => {
    fc.assert(
      fc.property(inputArb, hintArb, (input, hint) => {
        const a = detect(input, registry, hint);
        expect(detect(input, registry, hint)).toEqual(a);
        expect(detect(input, registry, hint)).toEqual(a);
      }),
      RUNS,
    );
  });

  it('registry order independence and purity hold for installed packs', () => {
    fc.assert(
      fc.property(inputArb, hintArb, (input, hint) => {
        const packs = registry.getAll();
        const before = snapshot(registry);
        const x = detect(input, registry, hint);
        const y = detect(input, createRegistryFromPacks([...packs].reverse()), hint);
        expect(y).toEqual(x);
        for (const p of packs) {
          expect(scorePack(input, p, hint)).toBe(scorePack(input, p, hint));
        }
        expect(snapshot(registry)).toBe(before);
      }),
      RUNS,
    );
  });
});
