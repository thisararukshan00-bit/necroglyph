import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { convert } from './converter';
import { createLoader, type GoldenPair, type LanguagePackRegistry } from '../languagePacks/loader';
import type { LanguagePack, PostProcessor, RewriteRule } from '../languagePacks/types';

function makePack(opts: {
  rules?: RewriteRule[];
  singles?: RewriteRule[];
  combos?: RewriteRule[];
  postProcess?: PostProcessor;
}): LanguagePack {
  return {
    encodingName: 'T',
    displayName: 'T',
    language: 'T',
    script: 'T',
    verificationStatus: 'beta',
    version: { major: 1, minor: 0, patch: 0 },
    sourceReference: '',
    mappings: {
      rules: opts.rules ?? [],
      singles: opts.singles ?? [],
      combos: opts.combos ?? [],
    },
    postProcess: opts.postProcess ?? ((s) => s),
    signature: { distinctiveChars: [], distinctiveBigrams: [] },
    expectedUnicodeBlocks: [{ start: 0x0d80, end: 0x0dff }],
  };
}

const r = (legacy: string, unicode: string): RewriteRule => ({ legacy, unicode });

describe('convert (synthetic packs)', () => {
  it('applies rules before singles/combos at the same position', () => {
    const pack = makePack({ rules: [r('A', 'a')], singles: [r('a', 'X'), r('A', 'Y')] });
    expect(convert('A', pack).unicodeOutput).toBe('X');
  });

  it('applies stage-1 rules in declaration order (first match wins)', () => {
    const pack = makePack({ rules: [r('a', '1'), r('a', '2')] });
    expect(convert('a', pack).unicodeOutput).toBe('1');
    const pack2 = makePack({ rules: [r('a', '2'), r('ab', '3')] });
    expect(convert('ab', pack2).unicodeOutput).toBe('2b');
  });

  it('prefers a combo over singles, and the longest combo key wins', () => {
    const pack = makePack({
      combos: [r('ab', 'Q'), r('abc', 'R')],
      singles: [r('a', '1'), r('b', '2'), r('c', '3')],
    });
    expect(convert('ab', pack).unicodeOutput).toBe('Q');
    expect(convert('abc', pack).unicodeOutput).toBe('R');
    expect(convert('abd', pack).unicodeOutput).toBe('Qd');
  });

  it('records unmatched non-ASCII chars with original position and code point, passing them through', () => {
    const pack = makePack({ singles: [r('a', 'X')] });
    const res = convert('a\u00e9a\u20ac', pack);
    expect(res.unicodeOutput).toBe('X\u00e9X\u20ac');
    expect(res.unmatchedGlyphs).toEqual([
      { position: 1, originalCodePoint: 0xe9 },
      { position: 3, originalCodePoint: 0x20ac },
    ]);
    expect(res.unmatchedCount).toBe(2);
  });

  it('passes ASCII, whitespace and Unicode punctuation through silently', () => {
    const pack = makePack({ singles: [r('a', 'X')] });
    const input = 'a b\t\n1!\u201c\u2014\u201d \u00a0';
    const res = convert(input, pack);
    expect(res.unicodeOutput).toBe('X b\t\n1!\u201c\u2014\u201d \u00a0');
    expect(res.unmatchedGlyphs).toEqual([]);
    expect(res.unmatchedCount).toBe(0);
  });

  it('maps position to the ORIGINAL input when stage 1 changes lengths', () => {
    const pack = makePack({ rules: [r('xy', 'z')] });
    const res = convert('xy\u00e9', pack);
    expect(res.unicodeOutput).toBe('z\u00e9');
    expect(res.unmatchedGlyphs).toEqual([{ position: 2, originalCodePoint: 0xe9 }]);

    const grow = makePack({ rules: [r('x', 'abc')] });
    const res2 = convert('x\u00e9', grow);
    expect(res2.unmatchedGlyphs).toEqual([{ position: 1, originalCodePoint: 0xe9 }]);
  });

  it('counts a surrogate pair as one code point', () => {
    const pack = makePack({});
    const res = convert('a\u{1F600}b', pack);
    expect(res.charCount).toBe(3);
    expect(res.unicodeOutput).toBe('a\u{1F600}b');
    expect(res.unmatchedGlyphs).toEqual([{ position: 1, originalCodePoint: 0x1f600 }]);
  });

  it('returns the empty result for empty input', () => {
    expect(convert('', makePack({ singles: [r('a', 'X')] }))).toEqual({
      unicodeOutput: '',
      charCount: 0,
      unmatchedCount: 0,
      unmatchedGlyphs: [],
    });
  });

  it('keeps unmatchedCount equal to unmatchedGlyphs.length', () => {
    const pack = makePack({ rules: [r('xy', 'z')], singles: [r('a', 'X')] });
    for (const input of ['', 'a', '\u00e9', 'a\u00e9\u00e8xy\u20ac', '\u{1F600}\u{1F601}', 'abc \u201c']) {
      const res = convert(input, pack);
      expect(res.unmatchedCount).toBe(res.unmatchedGlyphs.length);
    }
  });

  it('calls postProcess once on the stage-2 output and returns its result', () => {
    const post = vi.fn((s: string) => `[${s.toUpperCase()}]`);
    const pack = makePack({ rules: [r('A', 'a')], singles: [r('a', 'x'), r('b', 'y')], postProcess: post });
    const res = convert('Ab', pack);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('xy');
    expect(res.unicodeOutput).toBe('[XY]');
  });

  it('returns input unchanged for an empty rule set', () => {
    const res = convert('hello, world 123', makePack({}));
    expect(res.unicodeOutput).toBe('hello, world 123');
    expect(res.unmatchedCount).toBe(0);
  });

  it('is pure: mappings unchanged and repeat calls equal', () => {
    const pack = makePack({
      rules: [r('xy', 'z')],
      singles: [r('a', 'X')],
      combos: [r('ab', 'Q')],
    });
    const before = structuredClone(pack.mappings);
    const first = convert('abxya\u00e9', pack);
    const second = convert('abxya\u00e9', pack);
    expect(pack.mappings).toEqual(before);
    expect(second).toEqual(first);
  });

  it('converts 100,000 characters in under 2000 ms (Req 4.6)', () => {
    const pack = makePack({
      rules: [r('xy', 'z')],
      combos: [r('ab', 'Q')],
      singles: [r('a', 'X'), r('b', 'Y')],
    });
    const input = 'abxya \u00e9'.repeat(14286).slice(0, 100000);
    expect(Array.from(input).length).toBe(100000);
    const start = performance.now();
    convert(input, pack);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('convert (real FM Abhaya pack golden tests)', () => {
  let registry: LanguagePackRegistry;
  let pack: LanguagePack;
  let golden: GoldenPair[] = [];

  beforeAll(async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      registry = await createLoader().loadAll();
    } finally {
      spy.mockRestore();
    }
    pack = registry.getByName('FM Abhaya')!;
    golden = registry.getGoldenTests('FM Abhaya');
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('loads the FM Abhaya pack with 15 golden pairs', () => {
    expect(pack).toBeDefined();
    expect(golden).toHaveLength(15);
  });

  // Golden pairs are read in beforeAll; load synchronously here for it.each naming.
  for (let idx = 0; idx < 15; idx++) {
    it(`golden pair #${idx + 1} converts exactly with no unmatched glyphs`, () => {
      const pair = golden[idx];
      expect(pair, `golden pair ${idx + 1} missing`).toBeDefined();
      const res = convert(pair.legacy, pack);
      expect(
        res.unicodeOutput,
        `legacy=${JSON.stringify(pair.legacy)}`,
      ).toBe(pair.unicode);
      expect(res.unmatchedCount).toBe(0);
    });
  }
});
