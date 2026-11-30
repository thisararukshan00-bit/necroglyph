// Feature: necroglyph, Property 3: Detector confidence monotonicity
// Validates: Requirements 3.6
//
// Req 3.6 speaks of appending a "distinctive character". The detector refines
// this: only STRONG distinctive chars carry the guarantee. STRONG means every
// distinctive char that is not in the exported WEAK_ASCII set (`.,;:!?*+/-%`)
// (non-ASCII distinctive chars are always strong). WEAK chars are deliberately
// excluded because common punctuation can lower density (see negative control).
import { describe, it, expect, vi } from 'vitest';
import * as fc from 'fast-check';
import { scorePack, WEAK_ASCII } from './detector';
import { createLoader } from '../languagePacks/loader';
import type { LanguagePack } from '../languagePacks/types';

const EPS = 1e-12;

function isStrong(cp: number): boolean {
  return !(cp <= 0x7f && WEAK_ASCII.has(String.fromCodePoint(cp)));
}

/** Strong chars derived the same way the detector does (signature + non-ASCII mapping keys). */
function strongCharsOf(pack: LanguagePack): string[] {
  const all = new Set<number>(pack.signature.distinctiveChars);
  const { singles, combos, rules } = pack.mappings;
  for (const list of [singles, combos, rules]) {
    for (const r of list) {
      for (const ch of Array.from(r.legacy)) {
        const cp = ch.codePointAt(0)!;
        if (cp > 0x7f) all.add(cp);
      }
    }
  }
  return [...all].filter(isStrong).map((cp) => String.fromCodePoint(cp));
}

function syntheticPack(): LanguagePack {
  return {
    encodingName: 'synthetic-test',
    displayName: 'Synthetic Test',
    language: 'test',
    script: 'test',
    verificationStatus: 'beta',
    version: { major: 1, minor: 0, patch: 0 },
    sourceReference: 'local test fixture',
    mappings: { rules: [], singles: [], combos: [] },
    postProcess: (s) => s,
    signature: { distinctiveChars: [0xa9, 0xe9, 0xae], distinctiveBigrams: ['ab'] },
    expectedUnicodeBlocks: [],
  };
}

async function loadRealPack(): Promise<LanguagePack> {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const registry = await createLoader().loadAll();
    const pack = registry.getAll().find((p) => p.encodingName.toLowerCase().includes('abhaya'));
    if (!pack) throw new Error('FM Abhaya pack not loaded');
    return pack;
  } finally {
    spy.mockRestore();
  }
}

const letterHeavy = fc
  .array(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyzTHE '.split('')), { minLength: 1, maxLength: 60 })
  .map((a) => a.join(''));

const arbitraryA = fc
  .oneof(fc.string({ minLength: 1 }), fc.fullUnicodeString({ minLength: 1 }), letterHeavy)
  .filter((s) => s.length > 0);

function suite(label: string, getPack: () => Promise<LanguagePack> | LanguagePack) {
  describe(label, () => {
    it('Property 3: appending strong chars never lowers the score', async () => {
      const pack = await getPack();
      const strong = strongCharsOf(pack);
      expect(strong.length).toBeGreaterThan(0);
      fc.assert(
        fc.property(
          arbitraryA,
          fc.array(fc.constantFrom(...strong), { minLength: 1, maxLength: 5 }),
          (a, extra) => {
            const b = a + extra.join('');
            return scorePack(b, pack) >= scorePack(a, pack) - EPS;
          },
        ),
        { numRuns: 1000 },
      );
    });

    it('Property 3: a single space plus a strong char scores above zero', async () => {
      const pack = await getPack();
      const strong = strongCharsOf(pack);
      fc.assert(
        fc.property(fc.constantFrom(...strong), (s) => {
          const a = ' ';
          const b = a + s;
          const sa = scorePack(a, pack);
          const sb = scorePack(b, pack);
          return sb >= sa - EPS && sa === 0 && sb > 0;
        }),
        { numRuns: 1000 },
      );
    });

    it('appending a strong char to an English sentence strictly raises the score', async () => {
      const pack = await getPack();
      const strong = strongCharsOf(pack);
      // Strictness needs net density > 0: a sentence with many common English
      // bigrams is clamped to 0 and one strong char cannot lift it, so use an
      // English sentence that contains none of the penalised bigrams.
      const sentence = 'My fuzzy wolf bags jumps';
      for (const s of strong) {
        expect(scorePack(sentence + s, pack)).toBeGreaterThan(scorePack(sentence, pack));
      }
    });
  });
}

suite('real FM Abhaya pack', loadRealPack);
suite('synthetic pack', syntheticPack);

describe('negative control: weak chars are outside the guarantee', () => {
  it('appending a weak char can lower the score', () => {
    const pack = syntheticPack();
    // "\u00a9" is strong (density 1). Adding "," counts only 0.5 but grows n.
    const a = '\u00a9';
    const b = a + ',';
    expect(scorePack(b, pack)).toBeLessThan(scorePack(a, pack));
  });
});
