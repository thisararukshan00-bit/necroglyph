import { describe, it, expect } from 'vitest';
import { getPackPostProcess, withPackPostProcess } from './postProcessors';
import type { LanguagePack } from './types';

function makePack(encodingName: string): LanguagePack {
  return {
    encodingName,
    displayName: encodingName,
    language: 'Sinhala',
    script: 'Sinhala',
    verificationStatus: 'beta',
    version: { major: 1, minor: 0, patch: 0 },
    sourceReference: '',
    mappings: { rules: [], singles: [{ legacy: 'a', unicode: 'b' }], combos: [] },
    postProcess: (s) => s,
    signature: { distinctiveChars: [], distinctiveBigrams: [] },
    expectedUnicodeBlocks: [{ start: 0x0d80, end: 0x0dff }],
  };
}

describe('getPackPostProcess', () => {
  it('returns a function for FM Abhaya that is identity today', () => {
    const fn = getPackPostProcess('FM Abhaya');
    expect(typeof fn).toBe('function');
    expect(fn!('abc')).toBe('abc');
  });

  it('returns undefined for an unknown encoding name', () => {
    expect(getPackPostProcess('No Such Encoding')).toBeUndefined();
  });
});

describe('withPackPostProcess', () => {
  it('reuses the same derived object and leaves the original unmodified', () => {
    const pack = makePack('FM Abhaya');
    const original = pack.postProcess;
    const a = withPackPostProcess(pack);
    const b = withPackPostProcess(pack);
    expect(a).toBe(b);
    expect(a).not.toBe(pack);
    expect(a.postProcess).toBe(getPackPostProcess('FM Abhaya'));
    expect(pack.postProcess).toBe(original);
  });

  it('returns the pack as-is when no post-process module exists', () => {
    const pack = makePack('No Such Encoding');
    expect(withPackPostProcess(pack)).toBe(pack);
  });
});
