// Feature: necroglyph, end-to-end Properties 6-9 (convert -> UTF-8 -> decode)
// Validates: Requirements 4.7, 4.9, 9.7
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { convert } from '../src/converter/converter';
import { serialise } from '../src/prettyPrinter/prettyPrinter';
import { loadPackForTests, isAllowedOutputCodePoint } from '../src/languagePacks/testUtils';
import type { LanguagePack } from '../src/languagePacks/types';

const { pack, pairs } = await loadPackForTests('FM Abhaya');

interface Piped {
  unicodeOutput: string;
  bytes: Uint8Array;
  out: string;
  unmatchedCount: number;
  positions: number[];
}

function pipeline(input: string, p: LanguagePack = pack): Piped {
  const r = convert(input, p);
  const s = serialise(r.unicodeOutput);
  if (!s.ok) throw new Error(`serialise failed: ${JSON.stringify(s.error)}`);
  const out = new TextDecoder('utf-8', { fatal: true }).decode(s.value);
  return {
    unicodeOutput: r.unicodeOutput,
    bytes: s.value,
    out,
    unmatchedCount: r.unmatchedCount,
    positions: r.unmatchedGlyphs.map((g) => g.position),
  };
}

const allKeys = Array.from(
  new Set([...pack.mappings.singles, ...pack.mappings.combos].map((r) => r.legacy)),
);
// Property 6 only: keys deliberately mapped to non-Sinhala symbols (bullets, etc.) are
// excluded by output value, the same filter as testUtils.containmentKeys.
const containedKeys = Array.from(
  new Set(
    [...pack.mappings.singles, ...pack.mappings.combos]
      .filter((r) =>
        Array.from(r.unicode).every((c) => isAllowedOutputCodePoint(c.codePointAt(0)!, pack)),
      )
      .map((r) => r.legacy),
  ),
);

const legacyText = (keys: string[]) =>
  fc
    .tuple(fc.array(fc.constantFrom(...keys), { minLength: 1, maxLength: 30 }), fc.constantFrom('', ' '))
    .map(([ks, sep]) => ks.join(sep));

describe('end-to-end converter properties (FM Abhaya)', () => {
  it('Property 6: containment survives UTF-8 round-trip', () => {
    fc.assert(
      fc.property(legacyText(containedKeys), (input) => {
        const r = convert(input, pack);
        const s = serialise(r.unicodeOutput);
        expect(s.ok).toBe(true);
        const p = pipeline(input);
        expect(p.out).toBe(r.unicodeOutput);
        for (const ch of p.out) {
          expect(isAllowedOutputCodePoint(ch.codePointAt(0)!, pack)).toBe(true);
        }
      }),
      { numRuns: 1000 },
    );
  });

  it('Property 7: whole pipeline is deterministic', () => {
    fc.assert(
      fc.property(legacyText(allKeys), (input) => {
        const a = pipeline(input);
        const b = pipeline(input);
        expect(Array.from(b.bytes)).toEqual(Array.from(a.bytes));
        expect(b.out).toBe(a.out);
      }),
      { numRuns: 1000 },
    );
  });

  it('Property 8: already-converted Sinhala passes through unchanged', () => {
    // unmatchedCount is intentionally not asserted for already-converted text (agreed in Task 7.6).
    const cp = fc.integer({ min: 0x0d80, max: 0x0dff }).map((n) => String.fromCodePoint(n));
    const piece = fc.oneof(cp, cp, cp, fc.constantFrom('\u200D', ' '));
    fc.assert(
      fc.property(fc.array(piece, { minLength: 1, maxLength: 40 }), (parts) => {
        const input = parts.join('');
        expect(pipeline(input).out).toBe(input);
      }),
      { numRuns: 1000 },
    );
  });

  it('Property 8: golden pairs are a fixed point of the pipeline', () => {
    expect(pairs).toHaveLength(15);
    for (const pair of pairs) {
      const once = pipeline(pair.legacy).out;
      expect(pipeline(once).out).toBe(once);
    }
  });

  it('Property 9: unmatched glyphs counted, positioned, and preserved', () => {
    // Unmatched glyphs must not appear in any pack key. 'ß' was removed because it is an
    // FM Abhaya key (ß -> රි).
    const GLYPHS = ['λ', 'Ω', '\u{1F600}'];
    const allLegacyKeys = [
      ...pack.mappings.rules,
      ...pack.mappings.singles,
      ...pack.mappings.combos,
    ].map((r) => r.legacy);
    for (const g of GLYPHS) {
      expect(allLegacyKeys.some((k) => k.includes(g))).toBe(false);
    }
    const arb = fc
      .tuple(fc.array(fc.constantFrom(...allKeys), { minLength: 1, maxLength: 30 }), fc.constantFrom('', ' '))
      .chain(([keys, sep]) =>
        fc
          .array(fc.array(fc.constantFrom(...GLYPHS), { maxLength: 3 }), {
            minLength: keys.length + 1,
            maxLength: keys.length + 1,
          })
          .filter((slots) => slots.some((s) => s.length > 0))
          .map((slots) => ({ keys, sep, slots })),
      );
    fc.assert(
      fc.property(arb, ({ keys, sep, slots }) => {
        let input = '';
        let cpIndex = 0;
        const expected: number[] = [];
        const expectedGlyphs: string[] = [];
        const add = (t: string) => {
          input += t;
          cpIndex += Array.from(t).length;
        };
        const addGlyphs = (gs: string[]) => {
          for (const g of gs) {
            expected.push(cpIndex);
            expectedGlyphs.push(g);
            add(g);
          }
        };
        addGlyphs(slots[0]);
        keys.forEach((k, i) => {
          add(k);
          if (i < keys.length - 1) add(sep);
          addGlyphs(slots[i + 1]);
        });

        const r = convert(input, pack);
        const p = pipeline(input);
        expect(r.unmatchedCount).toBe(expected.length);
        expect(p.unmatchedCount).toBe(expected.length);
        expect(p.positions).toEqual(expected);
        for (const g of new Set(expectedGlyphs)) {
          const want = expectedGlyphs.filter((x) => x === g).length;
          expect(p.out.split(g).length - 1).toBe(want);
        }
      }),
      { numRuns: 1000 },
    );
  });
});
