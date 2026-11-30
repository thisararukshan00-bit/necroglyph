// Test helpers for language packs.
// NOTE: this module imports `describe`/`it`/`expect` from 'vitest' and `fast-check`,
// so it must only be imported by Vitest test files (never by application code).
//
// Usage in a pack test file (Vitest supports top-level await):
//   const { pack, pairs } = await loadPackForTests('FM Abhaya');
//   runGoldenTests(pack, pairs);
//   runOutputBlockProperty(pack);
//   runDeterminismProperty(pack);
// Requirements: 10.2, 10.3
import { describe, it, expect, vi } from 'vitest';
import * as fc from 'fast-check';
import { convert } from '../converter/converter';
import { createLoader, type GoldenPair } from './loader';
import type { LanguagePack } from './types';

const WHITESPACE = /^\p{White_Space}$/u;
const PUNCTUATION = /^\p{P}$/u;
// ZWJ (U+200D) is outside the Sinhala block but Sinhala conjuncts require it.
const ZWJ = 0x200d;

/** Property 6 predicate: ASCII, ZWJ, pack's expected blocks, whitespace or punctuation. */
export function isAllowedOutputCodePoint(cp: number, pack: LanguagePack): boolean {
  if (cp <= 0x7f) return true;
  if (cp === ZWJ) return true;
  if (pack.expectedUnicodeBlocks.some((b) => cp >= b.start && cp <= b.end)) return true;
  const ch = String.fromCodePoint(cp);
  return WHITESPACE.test(ch) || PUNCTUATION.test(ch);
}

/** Loads all packs (console.error silenced) and returns the named pack with its golden pairs. */
export async function loadPackForTests(
  encodingName: string,
): Promise<{ pack: LanguagePack; pairs: GoldenPair[] }> {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const registry = await createLoader().loadAll();
    const pack = registry.getByName(encodingName);
    if (!pack) {
      throw new Error(`Language pack "${encodingName}" was not found or failed to load`);
    }
    return { pack, pairs: registry.getGoldenTests(encodingName) };
  } finally {
    spy.mockRestore();
  }
}

/** Registers one test per golden pair (exact match, no unmatched chars) plus a >= 5 pairs check. */
export function runGoldenTests(pack: LanguagePack, pairs: GoldenPair[]): void {
  describe(`${pack.encodingName} golden pairs`, () => {
    it('has at least 5 golden pairs', () => {
      expect(pairs.length).toBeGreaterThanOrEqual(5);
    });
    pairs.forEach((pair, i) => {
      it(`pair #${i}: ${JSON.stringify(pair.legacy)}`, () => {
        const result = convert(pair.legacy, pack);
        expect(result.unicodeOutput).toBe(pair.unicode);
        expect(result.unmatchedCount).toBe(0);
      });
    });
  });
}

/** Legacy keys whose mapped output is entirely allowed. Keys deliberately mapped to
 *  non-Sinhala symbols (e.g. bullets, multiplication sign) are filtered out by value. */
function containmentKeys(pack: LanguagePack): string[] {
  const all = [...pack.mappings.singles, ...pack.mappings.combos];
  const kept = all.filter((r) =>
    Array.from(r.unicode).every((c) => isAllowedOutputCodePoint(c.codePointAt(0)!, pack)),
  );
  return Array.from(new Set(kept.map((r) => r.legacy)));
}

/** Property 6: output-block containment (Req 9.7). */
export function runOutputBlockProperty(pack: LanguagePack, numRuns = 1000): void {
  it(`Property 6: ${pack.encodingName} output stays within expected blocks`, () => {
    const keys = containmentKeys(pack);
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
          if (!isAllowedOutputCodePoint(ch.codePointAt(0)!, pack)) return false;
        }
        return true;
      }),
      { numRuns },
    );
  });
}

/** Property 7: converter determinism (Req 4.9). */
export function runDeterminismProperty(pack: LanguagePack, numRuns = 1000): void {
  it(`Property 7: ${pack.encodingName} conversion is deterministic`, () => {
    const keys = [...pack.mappings.singles, ...pack.mappings.combos].map((r) => r.legacy);
    const joined = fc
      .array(fc.constantFrom(...keys), { minLength: 1, maxLength: 30 })
      .map((a) => a.join(''));
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.fullUnicodeString(), joined), (input) => {
        const a = convert(input, pack);
        const b = convert(input, pack);
        const c = convert(input, pack);
        expect(b).toEqual(a);
        expect(c).toEqual(a);
      }),
      { numRuns },
    );
  });
}
