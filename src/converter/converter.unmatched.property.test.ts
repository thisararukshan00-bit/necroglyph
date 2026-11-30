// Feature: necroglyph, Property 9: Unmatched glyph accounting
// Validates: Requirements 4.7
import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import { convert } from './converter';
import { createLoader } from '../languagePacks/loader';
import type { LanguagePack } from '../languagePacks/types';

const MAPPED = ['a', 'b', 'c', 'd', 'e', 'f'];
const SINHALA = ['අ', 'ආ', 'ඇ', 'ඉ', 'ඊ', 'උ'];
const UNMAPPED_ASCII = ['x', 'y', '1', ' '];
const SILENT_NON_ASCII = ['\u201C', '\u2014', '\u00A0'];
const GLYPHS = ['é', 'ß', '€', 'Ω', 'λ', '\u{1F600}'];

const pack: LanguagePack = {
  encodingName: 'Synthetic',
  displayName: 'Synthetic',
  language: 'Test',
  script: 'Test',
  verificationStatus: 'beta',
  version: { major: 1, minor: 0, patch: 0 },
  sourceReference: 'synthetic',
  mappings: {
    rules: [],
    singles: MAPPED.map((l, i) => ({ legacy: l, unicode: SINHALA[i] })),
    combos: [{ legacy: 'ab', unicode: 'ඎ' }],
  },
  postProcess: (s) => s,
  signature: { distinctiveChars: [], distinctiveBigrams: [] },
  expectedUnicodeBlocks: [],
};

const token = fc.oneof(
  fc.constantFrom(...MAPPED),
  fc.constantFrom(...UNMAPPED_ASCII),
  fc.constantFrom(...SILENT_NON_ASCII),
  fc.constantFrom(...GLYPHS),
);

describe('Property 9: Unmatched glyph accounting', () => {
  it('records exactly the unmapped non-ASCII, non-punctuation, non-whitespace glyphs', () => {
    fc.assert(
      fc.property(
        fc.array(token, { maxLength: 40 }),
        fc.array(token, { maxLength: 20 }),
        fc.constantFrom(...GLYPHS),
        (before, after, glyph) => {
          const tokens = [...before, glyph, ...after];
          const input = tokens.join('');
          const chars = Array.from(input);
          const expected: number[] = [];
          chars.forEach((c, i) => {
            if (GLYPHS.includes(c)) expected.push(i);
          });
          expect(expected.length).toBeGreaterThanOrEqual(1);

          const r = convert(input, pack);
          expect(r.unmatchedGlyphs.length).toBe(expected.length);
          expect(r.unmatchedCount).toBe(expected.length);
          expect(r.unmatchedGlyphs.map((g) => g.position)).toEqual(expected);
          for (const g of r.unmatchedGlyphs) {
            expect(g.originalCodePoint).toBe(chars[g.position].codePointAt(0));
            expect(r.unicodeOutput).toContain(String.fromCodePoint(g.originalCodePoint));
          }
        },
      ),
      { numRuns: 1000 },
    );
  });

  it('real FM Abhaya golden strings with a trailing λ report exactly one unmatched glyph', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let registry;
    try {
      registry = await createLoader().loadAll();
    } finally {
      spy.mockRestore();
    }
    const real = registry.getByName('FM Abhaya')!;
    const pairs = registry.getGoldenTests('FM Abhaya');
    expect(pairs).toHaveLength(15);
    for (const p of pairs) {
      const r = convert(p.legacy + 'λ', real);
      expect(r.unmatchedCount).toBe(1);
      expect(r.unmatchedGlyphs[0].position).toBe(Array.from(p.legacy).length);
      expect(r.unmatchedGlyphs[0].originalCodePoint).toBe(0x3bb);
    }
  });
});
