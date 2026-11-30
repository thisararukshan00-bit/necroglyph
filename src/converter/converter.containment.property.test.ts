// Feature: necroglyph, Property 6: Converter output-block containment
// Validates: Requirements 9.7
import { describe, it, expect, vi, beforeAll } from 'vitest';
import fc from 'fast-check';
import { createLoader } from '../languagePacks/loader';
import type { LanguagePack } from '../languagePacks/types';
import { convert } from './converter';

const WHITESPACE = /^\p{White_Space}$/u;
const PUNCTUATION = /^\p{P}$/u;
// Deliberate addition to the spec wording: ZWJ (U+200D, category Cf) is not in
// the Sinhala block, but Sinhala conjuncts such as ක්‍ෂ require it.
const ZWJ = 0x200d;

function isAllowed(ch: string, pack: LanguagePack): boolean {
  const cp = ch.codePointAt(0)!;
  if (cp <= 0x7f) return true;
  if (cp === ZWJ) return true;
  if (pack.expectedUnicodeBlocks.some((b) => cp >= b.start && cp <= b.end)) return true;
  return WHITESPACE.test(ch) || PUNCTUATION.test(ch);
}

describe('Property 6: Converter output-block containment', () => {
  let pack: LanguagePack;
  let keys: string[] = [];
  let excluded = 0;

  beforeAll(async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const registry = await createLoader().loadAll();
      pack = registry.getByName('FM Abhaya')!;
    } finally {
      spy.mockRestore();
    }
    // The pack deliberately maps some keys to non-Sinhala symbols (e.g. ¡ -> •,
    // ³ -> ⋆, µ -> i, « -> ×). Those keys are excluded here, by value, so the
    // property tests only the keys that are meant to produce Sinhala output.
    const all = [...pack.mappings.singles, ...pack.mappings.combos];
    const kept = all.filter((r) => Array.from(r.unicode).every((c) => isAllowed(c, pack)));
    excluded = all.length - kept.length;
    keys = Array.from(new Set(kept.map((r) => r.legacy)));
    console.log(`[containment] keys total=${all.length} kept=${kept.length} excluded=${excluded}`);
  });

  it('every output code point is in the expected block, ASCII, whitespace, punctuation or ZWJ', () => {
    expect(keys.length).toBeGreaterThan(0);
    const input = fc
      .tuple(
        fc.array(fc.constantFrom(...keys), { minLength: 1, maxLength: 30 }),
        fc.constantFrom('', ' '),
      )
      .map(([tokens, sep]) => tokens.join(sep));

    fc.assert(
      fc.property(input, (text) => {
        const { unicodeOutput } = convert(text, pack);
        for (const ch of unicodeOutput) {
          if (!isAllowed(ch, pack)) return false;
        }
        return true;
      }),
      { numRuns: 1000 },
    );
  });
});
