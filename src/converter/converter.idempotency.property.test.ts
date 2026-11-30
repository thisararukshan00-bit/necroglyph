// Feature: necroglyph, Property 8: Converter idempotency
// Validates: Requirements 4.9
import { describe, it, expect, beforeAll, vi } from 'vitest';
import * as fc from 'fast-check';
import { convert } from './converter';
import { createLoader, type LanguagePackRegistry } from '../languagePacks/loader';
import type { LanguagePack } from '../languagePacks/types';

let registry: LanguagePackRegistry;
let pack: LanguagePack;

beforeAll(async () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    registry = await createLoader().loadAll();
  } finally {
    spy.mockRestore();
  }
  const p = registry.getByName('FM Abhaya');
  if (!p) throw new Error('FM Abhaya pack not loaded');
  pack = p;
});

const inSinhala = (cp: number) => cp >= 0x0d80 && cp <= 0x0dff;

describe('Property 8: Converter idempotency', () => {
  it('guard: no FM Abhaya legacy key contains a Sinhala code point', () => {
    const { rules, singles, combos } = pack.mappings;
    for (const r of [...rules, ...singles, ...combos]) {
      for (const ch of r.legacy) {
        expect(inSinhala(ch.codePointAt(0)!)).toBe(false);
      }
    }
  });

  // NOTE: No FM Abhaya legacy key contains a Sinhala code point, so nothing in
  // such input can match; the property relies on that (see guard test above).
  it('already-converted Unicode Sinhala text passes through unchanged', () => {
    const sinhalaCp = fc.integer({ min: 0x0d80, max: 0x0dff });
    const sep = fc.constantFrom('', '\u200D', ' ');
    const arb = fc
      .array(fc.tuple(sinhalaCp, sep), { minLength: 1, maxLength: 60 })
      .map((items) => items.map(([cp, s]) => String.fromCodePoint(cp) + s).join(''));
    fc.assert(
      fc.property(arb, (s) => {
        const r = convert(s, pack);
        // The converter counts already-converted Sinhala letters as unmatched glyphs
        // (they match no legacy key and are non-ASCII, non-punctuation), so
        // unmatchedCount is not asserted; Req 4.9 idempotency concerns the output only.
        return r.unicodeOutput === s;
      }),
      { numRuns: 1000 },
    );
  });

  it('double conversion of golden outputs is stable', () => {
    const golden = registry.getGoldenTests('FM Abhaya');
    expect(golden.length).toBe(15);
    for (const g of golden) {
      const once = convert(g.legacy, pack).unicodeOutput;
      const twice = convert(once, pack).unicodeOutput;
      expect(twice).toBe(once);
    }
  });
});
