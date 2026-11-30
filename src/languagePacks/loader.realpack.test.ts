import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createLoader, type LanguagePackRegistry } from './loader';

const SUB_RANGES: Record<string, Array<[number, number]>> = {
  vowels: [[0x0d85, 0x0d96]],
  consonants: [[0x0d9a, 0x0dc6]],
  signs: [
    [0x0dca, 0x0ddf],
    [0x0d82, 0x0d83],
  ],
};

function cps(s: string): number[] {
  return Array.from(s).map((c) => c.codePointAt(0)!);
}

describe('real language-packs folder (Requirements 4.12, 10.1)', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let registry: LanguagePackRegistry;

  beforeEach(async () => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    registry = await createLoader().loadAll();
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('loads exactly one pack, FM Abhaya, as beta v1.0.0', () => {
    const all = registry.getAll();
    expect(all).toHaveLength(1);
    const p = all[0];
    expect(p.encodingName).toBe('FM Abhaya');
    expect(p.verificationStatus).toBe('beta');
    expect(p.version).toEqual({ major: 1, minor: 0, patch: 0 });
  });

  it('has the expected mapping counts', () => {
    const m = registry.getByName('FM Abhaya')!.mappings;
    expect(m.rules).toHaveLength(6);
    expect(m.singles).toHaveLength(191);
    expect(m.combos).toHaveLength(957);
  });

  it('skips DL-Manel (no rules file) and logs an error mentioning it', () => {
    expect(registry.getByName('DL-Manel')).toBeUndefined();
    const logged = errorSpy.mock.calls.map((c) => c.join(' ').toLowerCase());
    expect(logged.some((l) => l.includes('dl-manel'))).toBe(true);
  });

  describe('golden pairs', () => {
    it('returns 15 well-formed, unique pairs', () => {
      const pairs = registry.getGoldenTests('FM Abhaya');
      expect(pairs).toHaveLength(15);
      for (const p of pairs) {
        expect(typeof p.legacy).toBe('string');
        expect(p.legacy.length).toBeGreaterThan(0);
        expect(typeof p.unicode).toBe('string');
        expect(p.unicode.length).toBeGreaterThan(0);
      }
      expect(new Set(pairs.map((p) => p.legacy)).size).toBe(pairs.length);
    });

    it('has at least 5 pairs covering at least 3 distinct Sinhala sub-ranges', () => {
      const pairs = registry.getGoldenTests('FM Abhaya');
      expect(pairs.length).toBeGreaterThanOrEqual(5);
      const all = pairs.flatMap((p) => cps(p.unicode));
      const covered = Object.entries(SUB_RANGES).filter(([, rs]) =>
        all.some((cp) => rs.some(([a, b]) => cp >= a && cp <= b)),
      );
      expect(covered.length).toBeGreaterThanOrEqual(3);
    });

    it('unicode contains only Sinhala block, ASCII/whitespace, or ZWJ', () => {
      const violations: string[] = [];
      for (const p of registry.getGoldenTests('FM Abhaya')) {
        for (const cp of cps(p.unicode)) {
          const ok = (cp >= 0x0d80 && cp <= 0x0dff) || cp <= 0x7f || cp === 0x200d;
          if (!ok) violations.push(`U+${cp.toString(16).toUpperCase()} in "${p.unicode}"`);
        }
      }
      expect(violations).toEqual([]);
    });
  });

  describe('provenance', () => {
    // These synthetic pairs do not by themselves justify marking the pack
    // verified. Changing provenance to "real" must be a conscious edit.
    it('is "synthetic" for the file and every pair', () => {
      const raw = JSON.parse(
        readFileSync(resolve(__dirname, '../../language-packs/fm-abhaya/golden-tests.json'), 'utf8'),
      );
      expect(raw.provenance).toBe('synthetic');
      expect(raw.pairs.length).toBeGreaterThan(0);
      for (const p of raw.pairs) expect(p.provenance).toBe('synthetic');
    });
  });
});
