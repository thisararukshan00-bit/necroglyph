import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { detect, scorePack } from './detector';
import { createLoader, createRegistryFromPacks } from '../languagePacks/loader';
import type { LanguagePackRegistry } from '../languagePacks/loader';
import type { LanguagePack, RewriteRule } from '../languagePacks/types';

function makePack(
  name: string,
  opts: { chars?: number[]; bigrams?: string[]; singles?: RewriteRule[] } = {},
): LanguagePack {
  return {
    encodingName: name,
    displayName: `${name} display`,
    language: 'Sinhala',
    script: 'Sinhala',
    verificationStatus: 'beta',
    version: { major: 1, minor: 0, patch: 0 },
    sourceReference: 'synthetic',
    mappings: { rules: [], singles: opts.singles ?? [], combos: [] },
    postProcess: (s) => s,
    signature: {
      distinctiveChars: opts.chars ?? [],
      distinctiveBigrams: opts.bigrams ?? [],
    },
    expectedUnicodeBlocks: [{ start: 0x0d80, end: 0x0dff }],
  };
}

const C = '\u00A9'; // 0xA9
const E = '\u00E9'; // 0xE9

describe('detect / scorePack (synthetic packs)', () => {
  it('ranks a pack matching more of the input above one matching less', () => {
    const low = makePack('Low', { chars: [0xa9] });
    const high = makePack('High', { chars: [0xa9, 0xe9] });
    const reg = createRegistryFromPacks([low, high]);
    const res = detect(`${C}${E}ab`, reg);
    expect(res.map((r) => r.encodingName)).toEqual(['High', 'Low']);
    for (let i = 1; i < res.length; i++) {
      expect(res[i - 1].confidenceScore).toBeGreaterThanOrEqual(res[i].confidenceScore);
    }
  });

  it('breaks ties by encodingName ascending regardless of insertion order', () => {
    const a = makePack('Alpha', { chars: [0xa9] });
    const z = makePack('Zeta', { chars: [0xa9] });
    const r1 = detect(`${C}${C}x`, createRegistryFromPacks([z, a]));
    const r2 = detect(`${C}${C}x`, createRegistryFromPacks([a, z]));
    expect(r1.map((r) => r.encodingName)).toEqual(['Alpha', 'Zeta']);
    expect(r2.map((r) => r.encodingName)).toEqual(['Alpha', 'Zeta']);
  });

  it('returns one lowConfidence result when no features are present', () => {
    const reg = createRegistryFromPacks([
      makePack('A', { chars: [0xa9] }),
      makePack('B', { chars: [0xe9] }),
    ]);
    const res = detect('xyz 123', reg);
    expect(res).toHaveLength(1);
    expect(res[0].lowConfidence).toBe(true);
    expect(res[0].confidenceScore).toBeLessThanOrEqual(0.1);
  });

  it('marks strong matches as not lowConfidence', () => {
    const reg = createRegistryFromPacks([makePack('A', { chars: [0xa9] })]);
    const res = detect(`${C}${C}${C}x`, reg);
    expect(res[0].lowConfidence).toBe(false);
    expect(res[0].confidenceScore).toBeGreaterThan(0.1);
  });

  it('returns at least one candidate for non-empty input; [] for empty input or registry', () => {
    const reg = createRegistryFromPacks([makePack('A', { chars: [0xa9] })]);
    expect(detect('q', reg).length).toBeGreaterThanOrEqual(1);
    expect(detect('', reg)).toEqual([]);
    expect(detect('abc', createRegistryFromPacks([]))).toEqual([]);
  });

  it('caps results at 10 when 12 packs all match', () => {
    const packs = Array.from({ length: 12 }, (_, i) =>
      makePack(`P${String(i).padStart(2, '0')}`, { chars: [0xa9] }),
    );
    const res = detect(`${C}${C}${C}`, createRegistryFromPacks(packs));
    expect(res).toHaveLength(10);
    expect(res.map((r) => r.encodingName)).toEqual(
      packs.slice(0, 10).map((p) => p.encodingName),
    );
  });

  describe('font hint', () => {
    const pack = makePack('FM Test', { chars: [0xa9] });

    it('adds exactly +0.3 to a low-scoring pack, case/whitespace-insensitively', () => {
      const base = scorePack('abc', pack);
      expect(base).toBeLessThanOrEqual(0.1);
      expect(scorePack('abc', pack, 'FM Test')).toBeCloseTo(base + 0.3, 10);
      expect(scorePack('abc', pack, '  fm test  ')).toBeCloseTo(base + 0.3, 10);
    });

    it('caps the boosted score at 1.0', () => {
      const input = C.repeat(8);
      expect(scorePack(input, pack)).toBeGreaterThan(0.9);
      expect(scorePack(input, pack, 'FM Test')).toBe(1);
    });

    it('does not change the score for a non-matching hint', () => {
      expect(scorePack('abc', pack, 'Other Font')).toBe(scorePack('abc', pack));
      expect(scorePack(`${C}x`, pack, 'FM')).toBe(scorePack(`${C}x`, pack));
    });
  });

  it('keeps scores finite and within [0,1]', () => {
    const pack = makePack('A', { chars: [0xa9], bigrams: [`${C}${E}`] });
    const inputs = ['a', C, C.repeat(50), `${C}${E}`, 'the quick brown fox', '\u{1F600}', '...,,;;'];
    for (const s of inputs) {
      for (const hint of [undefined, 'A']) {
        const v = scorePack(s, pack, hint);
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('Req 3.4: detects a 10 000-character input in under 500 ms', () => {
    const reg = createRegistryFromPacks([
      makePack('A', { chars: [0xa9, 0xe9], bigrams: [`${C}${E}`] }),
      makePack('B', { chars: [0xe9] }),
      makePack('C', { chars: [0xa9] }),
    ]);
    const input = `${C}${E}abc, de.`.repeat(1000).slice(0, 10000);
    expect(input).toHaveLength(10000);
    const t0 = performance.now();
    const res = detect(input, reg);
    const elapsed = performance.now() - t0;
    expect(res.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(500);
  });
});

describe('detect (real registry)', () => {
  let registry: LanguagePackRegistry;
  let fm: LanguagePack;
  let errSpy: ReturnType<typeof vi.spyOn>;

  beforeAll(async () => {
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    registry = await createLoader().loadAll();
    fm = registry.getByName('FM Abhaya')!;
  });

  afterAll(() => {
    errSpy.mockRestore();
  });

  it('loads the FM Abhaya pack', () => {
    expect(fm).toBeDefined();
  });

  it('Req 3.8: ASCII-only FM Abhaya sample is scored, not rejected', () => {
    const sample = 'Y%S ,xld';
    expect(scorePack(sample, fm)).toBeGreaterThan(0.1);
    const res = detect(sample, registry);
    expect(res[0].encodingName).toBe('FM Abhaya');
    expect(res[0].lowConfidence).toBe(false);
  });

  const english = [
    "Hello, world. It's 50% off; buy now!",
    'The quick brown fox jumps over the lazy dog.',
    "She said, 'we'll be there at 7.30; don't wait.'",
    'Invoice 2024-11: total 1,250.00 (incl. 15% tax); pay within 30 days.',
    'Meeting notes: agenda, minutes, actions; owners, dates. Thanks!',
    'It is what it is, and that is fine; really, truly, 100% fine.',
    'In the beginning of the season, the team gathered together to discuss what they ' +
      'had learned from the previous year. There were many things to consider, including ' +
      "the weather, the schedule, and the players' health; each of these mattered. " +
      "Then, after a long conversation, they agreed that they'd start training on the " +
      'first of March, with 20% more practice time than before. Everyone left the room ' +
      'feeling confident, hopeful, and ready to work.',
  ];

  it.each(english.map((s) => [s.slice(0, 30), s]))(
    'plain English "%s…" is low confidence for FM Abhaya',
    (_label, text) => {
      expect(scorePack(text, fm)).toBeLessThanOrEqual(0.1);
      const res = detect(text, registry);
      expect(res).toHaveLength(1);
      expect(res[0].lowConfidence).toBe(true);
    },
  );

  it('real Unicode Sinhala text scores <= 0.1', () => {
    expect(scorePack('ශ්‍රී ලංකාව', fm)).toBeLessThanOrEqual(0.1);
  });

  it('golden legacy strings: at least 8 of 15 score > 0.1', () => {
    // KNOWN LIMITATION: 7 golden strings (starting `uf.a ku`, `wms .ug`,
    // `.qre;qud`, `fmd; lshjkak`, `Tng ia;Q;shs`, `isxy,`, `c,h fndkak`) score
    // <= 0.1. They contain no strong distinctive char and no signature bigram,
    // only letters and ordinary weak punctuation (`.`, `;`, `,`), and weak chars
    // count only when corroborated. (Previously 10 of 15 passed because lone weak
    // chars scored on their own, which also made short English text such as
    // "up we 0%" score > 0.1; that was the false positive property 6.6 caught.)
    // The manual encoding override covers these cases. Deliberately not special-cased.
    const golden = registry.getGoldenTests('FM Abhaya');
    expect(golden).toHaveLength(15);
    const detected = golden.filter((g) => scorePack(g.legacy, fm) > 0.1);
    expect(detected.length).toBeGreaterThanOrEqual(8);
  });
  it('a lone weak char never scores > 0.1 on short strings', () => {
    for (const s of ['up we 0%', 'a, b', 'Hello.', 'x;y', '%']) {
      expect(scorePack(s, fm)).toBeLessThanOrEqual(0.1);
    }
  });
  it('weak chars corroborated by a strong char or bigram are counted', () => {
    expect(scorePack('Y%S ,xld', fm)).toBeGreaterThan(0.1);
    // same weak chars without the corroborating bigram/strong char score lower
    expect(scorePack('Y%S ,xld', fm)).toBeGreaterThan(scorePack('YxS xxld', fm));
  });  it('letters-only "fmd" scores 0 (documented limitation)', () => {
    expect(scorePack('fmd', fm)).toBe(0);
  });
});
