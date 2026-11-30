// Feature: necroglyph, Property 4: Detection result count bounds
// Validates: Requirements 3.1, 3.5
import { describe, it, expect, beforeAll, vi } from 'vitest';
import * as fc from 'fast-check';
import { detect } from './detector';
import {
  createLoader,
  createRegistryFromPacks,
  type LanguagePackRegistry,
} from '../languagePacks/loader';
import type { LanguagePack } from '../languagePacks/types';

const RUNS = { numRuns: 1000 };

const cpArb = fc.integer({ min: 0x21, max: 0xff });
const keyArb = fc.oneof(
  fc.integer({ min: 0x21, max: 0xff }).map((c) => String.fromCodePoint(c)),
  fc.integer({ min: 0x80, max: 0x2fff }).map((c) => String.fromCodePoint(c)),
);

const packArb = (name: string): fc.Arbitrary<LanguagePack> =>
  fc
    .record({
      chars: fc.array(cpArb, { maxLength: 20 }),
      bigrams: fc.array(
        fc.tuple(cpArb, cpArb).map(([a, b]) => String.fromCodePoint(a, b)),
        { maxLength: 10 },
      ),
      singles: fc.array(fc.record({ legacy: keyArb, unicode: fc.constant('\u0d80') }), {
        minLength: 1,
        maxLength: 4,
      }),
    })
    .map(({ chars, bigrams, singles }) => ({
      encodingName: name,
      displayName: `Display ${name}`,
      language: 'Test',
      script: 'Test',
      verificationStatus: 'beta' as const,
      version: { major: 1, minor: 0, patch: 0 },
      sourceReference: '',
      mappings: { rules: [], singles, combos: [] },
      postProcess: (s: string) => s,
      signature: { distinctiveChars: chars, distinctiveBigrams: bigrams },
      expectedUnicodeBlocks: [{ start: 0x0d80, end: 0x0dff }],
    }));

const registryArb: fc.Arbitrary<LanguagePackRegistry> = fc
  .uniqueArray(fc.stringMatching(/^[A-Za-z0-9_-]{1,12}$/), { minLength: 1, maxLength: 15 })
  .chain((names) => fc.tuple(...names.map(packArb)))
  .map((packs) => createRegistryFromPacks(packs));

const inputArb = fc.oneof(
  fc.fullUnicodeString({ minLength: 1 }),
  fc.string({ minLength: 1 }),
  fc.array(fc.integer({ min: 0x20, max: 0xff }).map((c) => String.fromCharCode(c)), { minLength: 1 }).map((a) => a.join('')),
);

function checkResults(input: string, registry: LanguagePackRegistry, fontHint?: string): void {
  const results = detect(input, registry, fontHint);
  const names = new Set(registry.getAll().map((p) => p.encodingName));
  expect(results.length).toBeGreaterThanOrEqual(1);
  expect(results.length).toBeLessThanOrEqual(10);
  for (const r of results) {
    expect(Number.isFinite(r.confidenceScore)).toBe(true);
    expect(r.confidenceScore).toBeGreaterThanOrEqual(0);
    expect(r.confidenceScore).toBeLessThanOrEqual(1);
    expect(r.lowConfidence).toBe(r.confidenceScore <= 0.1);
    expect(names.has(r.encodingName)).toBe(true);
  }
  if (results.length > 1) {
    for (const r of results) expect(r.confidenceScore).toBeGreaterThan(0.1);
  }
  expect(new Set(results.map((r) => r.encodingName)).size).toBe(results.length);
  for (let i = 1; i < results.length; i++) {
    const a = results[i - 1];
    const b = results[i];
    expect(a.confidenceScore).toBeGreaterThanOrEqual(b.confidenceScore);
    if (a.confidenceScore === b.confidenceScore) {
      expect(a.encodingName < b.encodingName).toBe(true);
    }
  }
}

describe('Property 4: Detection result count bounds (synthetic registries)', () => {
  it('non-empty input yields 1..10 bounded, sorted, unique results', () => {
    fc.assert(
      fc.property(inputArb, registryArb, (input, registry) => {
        checkResults(input, registry);
      }),
      RUNS,
    );
  });

  it('fontHint does not break bounds', () => {
    fc.assert(
      fc.property(
        inputArb,
        registryArb,
        fc.option(fc.string(), { nil: undefined }),
        fc.boolean(),
        (input, registry, hint, useRealName) => {
          const first = registry.getAll()[0].encodingName;
          checkResults(input, registry, useRealName ? first : hint);
        },
      ),
      RUNS,
    );
  });
});

describe('Property 4: Detection result count bounds (real registry)', () => {
  let real: LanguagePackRegistry;
  beforeAll(async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      real = await createLoader().loadAll();
    } finally {
      spy.mockRestore();
    }
  });

  it('bounds hold for non-empty input', () => {
    expect(real.getAll().length).toBeGreaterThan(0);
    fc.assert(
      fc.property(inputArb, (input) => {
        checkResults(input, real);
      }),
      RUNS,
    );
  });

  it('bounds hold with arbitrary or real-pack fontHint', () => {
    const names = real.getAll().map((p) => p.encodingName);
    fc.assert(
      fc.property(
        inputArb,
        fc.oneof(fc.string(), fc.constantFrom(...names)),
        (input, hint) => {
          checkResults(input, real, hint);
        },
      ),
      RUNS,
    );
  });
});

describe('Property 4: empty cases', () => {
  it('empty input returns []', async () => {
    const reg = createRegistryFromPacks([]);
    expect(detect('', reg)).toEqual([]);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const real = await createLoader().loadAll();
    spy.mockRestore();
    expect(detect('', real)).toEqual([]);
  });

  it('empty registry returns []', () => {
    expect(detect('abc', createRegistryFromPacks([]))).toEqual([]);
  });
});
