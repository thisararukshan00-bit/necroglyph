import { describe, it, expect } from 'vitest';
import { strings } from './en';

const FORBIDDEN = /verified accuracy|guaranteed|100%|perfect/i;

/** Collect every leaf string; functions are called with sample args. */
function leaves(node: unknown, path = 'strings'): Array<[string, unknown]> {
  if (typeof node === 'function') {
    return [[path, (node as (...a: unknown[]) => unknown)('sample.txt', '1,234')]];
  }
  if (node !== null && typeof node === 'object') {
    return Object.entries(node).flatMap(([k, v]) => leaves(v, `${path}.${k}`));
  }
  return [[path, node]];
}

describe('en strings', () => {
  it('has the exact required strings', () => {
    expect(strings.detection.notLegacy).toBe(
      'Not legacy text — encoding could not be identified',
    );
    expect(strings.packs.betaLabel).toBe('Beta');
    expect(strings.detection.autoDetectOption).toBe('Auto-detect');
    expect(strings.conversion.success).toBe('Full conversion — no unmatched glyphs');
    expect(strings.conversion.alreadyUnicode).toBe(
      'This text already looks like Unicode Sinhala.',
    );
  });

  it('parameterised strings contain their arguments', () => {
    expect(strings.input.fileLoaded('a.txt', '1,234')).toContain('a.txt');
    expect(strings.input.fileLoaded('a.txt', '1,234')).toContain('1,234');
    expect(strings.fileErrors.unsupportedType('.pdf')).toContain('.pdf');
    expect(strings.detection.confidence('87')).toContain('87');
    expect(strings.conversion.unmatchedWarning('7')).toContain('7');
    const counts = strings.conversion.counts('250', '3');
    expect(counts).toContain('250');
    expect(counts).toContain('3');
    expect(counts).toContain('converted');
    expect(strings.input.charLimitReached('1,000')).toContain('1,000');
    expect(strings.seance.inputTooLarge('50,000')).toContain('50,000');
    expect(strings.seance.confidence('64')).toContain('64');
    expect(strings.announce.conversionComplete('250', '3')).toContain('250');
    const truncated = strings.report.truncated('100', '2,500');
    expect(truncated).toContain('100');
    expect(truncated).toContain('2,500');
    expect(strings.report.codePointValue('00E9', 'é')).toBe('U+00E9 (é)');
  });

  it('every leaf is a non-empty string and none overclaims accuracy', () => {
    const all = leaves(strings);
    expect(all.length).toBeGreaterThan(30);
    for (const [path, value] of all) {
      expect(typeof value, path).toBe('string');
      expect((value as string).length, path).toBeGreaterThan(0);
      expect(value as string, path).not.toMatch(FORBIDDEN);
    }
  });


  it('aria labels are plain and not themed', () => {
    for (const [path, value] of leaves(strings.aria, 'aria')) {
      expect(value as string, path).not.toMatch(/haunt|summon|resurrect|risen|spirit|ghost/i);
    }
  });
});

