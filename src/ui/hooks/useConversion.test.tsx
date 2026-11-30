import { describe, it, expect, vi, beforeAll } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { strings } from '../../i18n/en';
import {
  createLoader,
  createRegistryFromPacks,
  type LanguagePackRegistry,
} from '../../languagePacks/loader';
import type { LanguagePack } from '../../languagePacks/types';

const flags = vi.hoisted(() => ({ appendBang: false }));

vi.mock('../../languagePacks/postProcessors', async () => {
  const actual = await vi.importActual<typeof import('../../languagePacks/postProcessors')>(
    '../../languagePacks/postProcessors',
  );
  return {
    ...actual,
    withPackPostProcess: (p: LanguagePack) =>
      flags.appendBang ? { ...p, postProcess: (s: string) => s + '!' } : actual.withPackPostProcess(p),
  };
});

import { useConversion } from './useConversion';

function syntheticPack(encodingName: string, unicode: string): LanguagePack {
  return {
    encodingName,
    displayName: encodingName,
    language: 'Sinhala',
    script: 'Sinhala',
    verificationStatus: 'beta',
    version: { major: 1, minor: 0, patch: 0 },
    sourceReference: '',
    mappings: { rules: [], singles: [{ legacy: 'x', unicode }], combos: [] },
    postProcess: (s) => s,
    signature: { distinctiveChars: [], distinctiveBigrams: [] },
    expectedUnicodeBlocks: [{ start: 0x0d80, end: 0x0dff }],
  };
}

let real: LanguagePackRegistry;

beforeAll(async () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  real = await createLoader().loadAll();
  spy.mockRestore();
});

describe('useConversion', () => {
  it('converts the FM Abhaya golden pair with the real registry', () => {
    flags.appendBang = false;
    const pair = real.getGoldenTests('FM Abhaya').find((p) => p.legacy === 'fmd; lshjkak');
    expect(pair).toBeDefined();
    const { result } = renderHook(() => useConversion(real));
    let r: unknown;
    act(() => {
      r = result.current.convertText('fmd; lshjkak', 'FM Abhaya');
    });
    expect(r).not.toBeNull();
    expect(result.current.result?.unicodeOutput).toBe(pair!.unicode);
    expect(result.current.input).toBe('fmd; lshjkak');
    expect(result.current.pack).toBe(real.getByName('FM Abhaya'));
    expect(result.current.error).toBeNull();
  });

  it('reports noEncodingSelected for a null encoding name', () => {
    const { result } = renderHook(() => useConversion(real));
    act(() => {
      expect(result.current.convertText('abc', null)).toBeNull();
    });
    expect(result.current.error).toBe(strings.conversion.noEncodingSelected);
    expect(result.current.result).toBeNull();
  });

  it('reports noEncodingSelected for an unknown encoding name and a null registry', () => {
    const { result } = renderHook(() => useConversion(real));
    act(() => {
      result.current.convertText('abc', 'Nope');
    });
    expect(result.current.error).toBe(strings.conversion.noEncodingSelected);
    expect(result.current.result).toBeNull();

    const { result: noReg } = renderHook(() => useConversion(null));
    act(() => {
      noReg.current.convertText('abc', 'FM Abhaya');
    });
    expect(noReg.current.error).toBe(strings.conversion.noEncodingSelected);
  });

  it("applies the pack's post-processor", () => {
    flags.appendBang = true;
    try {
      const registry = createRegistryFromPacks([syntheticPack('Synth', 'අ')]);
      const { result } = renderHook(() => useConversion(registry));
      act(() => {
        result.current.convertText('x', 'Synth');
      });
      expect(result.current.result?.unicodeOutput.endsWith('!')).toBe(true);
      expect(result.current.error).toBeNull();
    } finally {
      flags.appendBang = false;
    }
  });

  it('reports serialisationError for a lone-surrogate output and clears the prior result', () => {
    flags.appendBang = false;
    const registry = createRegistryFromPacks([
      syntheticPack('Good', 'අ'),
      syntheticPack('Bad', '\uD800'),
    ]);
    const { result } = renderHook(() => useConversion(registry));
    act(() => {
      result.current.convertText('x', 'Good');
    });
    expect(result.current.result).not.toBeNull();
    act(() => {
      expect(result.current.convertText('x', 'Bad')).toBeNull();
    });
    expect(result.current.error).toBe(strings.conversion.serialisationError);
    expect(result.current.result).toBeNull();
  });

  it('reset clears result, input, pack and error', () => {
    flags.appendBang = false;
    const { result } = renderHook(() => useConversion(real));
    act(() => {
      result.current.convertText('fmd; lshjkak', 'FM Abhaya');
    });
    act(() => {
      result.current.reset();
    });
    expect(result.current.result).toBeNull();
    expect(result.current.input).toBe('');
    expect(result.current.pack).toBeNull();
    expect(result.current.error).toBeNull();
  });
});
