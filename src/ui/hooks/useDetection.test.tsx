import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDetection, DETECTION_BUDGET_MS } from './useDetection';
import { createRegistryFromPacks, createLoader } from '../../languagePacks/loader';
import type { LanguagePack } from '../../languagePacks/types';
import { createInputBufferManager } from '../../inputBuffer/inputBufferManager';

function makePack(encodingName: string, chars: number[]): LanguagePack {
  return {
    encodingName,
    displayName: encodingName,
    language: 'Test',
    script: 'Test',
    verificationStatus: 'beta',
    version: { major: 1, minor: 0, patch: 0 },
    sourceReference: '',
    mappings: { rules: [], singles: [], combos: [] },
    postProcess: (s) => s,
    signature: { distinctiveChars: chars, distinctiveBigrams: [] },
    expectedUnicodeBlocks: [],
  };
}

const registry = createRegistryFromPacks([makePack('Test-A', [0xa9]), makePack('Test-B', [0xaa])]);
// One distinctive char among ten: density 0.1, score well below the 1.0 cap.
const TEXT = '\u00a9qqqqqqqqq';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useDetection', () => {
  it('runs detection on the current buffer and stores and returns results', () => {
    const manager = createInputBufferManager();
    manager.write(TEXT);
    const { result } = renderHook(() => useDetection(registry, manager));
    expect(result.current.hasRun).toBe(false);

    let returned: ReturnType<typeof result.current.runDetection> = [];
    act(() => {
      returned = result.current.runDetection();
    });
    expect(returned[0].encodingName).toBe('Test-A');
    expect(result.current.results).toEqual(returned);
    expect(result.current.hasRun).toBe(true);
    expect(result.current.detecting).toBe(false);
    expect(result.current.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('passes the manager font hint to the detector (+0.3 bonus)', () => {
    const plain = createInputBufferManager();
    plain.write(TEXT);
    const hinted = createInputBufferManager();
    hinted.write(TEXT, 'Test-A');

    const a = renderHook(() => useDetection(registry, plain));
    const b = renderHook(() => useDetection(registry, hinted));
    let without: ReturnType<typeof a.result.current.runDetection> = [];
    let withHint: ReturnType<typeof b.result.current.runDetection> = [];
    act(() => {
      without = a.result.current.runDetection();
      withHint = b.result.current.runDetection();
    });
    const diff = withHint[0].confidenceScore - without[0].confidenceScore;
    expect(diff).toBeCloseTo(0.3, 5);
  });

  it('returns [] and leaves hasRun false when the registry is null', () => {
    const manager = createInputBufferManager();
    manager.write(TEXT);
    const { result } = renderHook(() => useDetection(null, manager));
    let returned: unknown[] = [1];
    act(() => {
      returned = result.current.runDetection();
    });
    expect(returned).toEqual([]);
    expect(result.current.hasRun).toBe(false);
    expect(result.current.durationMs).toBeNull();
  });

  it('warns once when detection exceeds the budget', () => {
    const manager = createInputBufferManager();
    manager.write(TEXT);
    const { result } = renderHook(() => useDetection(registry, manager));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Use an implementation-based mock: React may call performance.now() inside
    // act(), which would consume fixed once-values. The hook reads it twice back
    // to back around detect(), so elapsed is exactly DETECTION_BUDGET_MS + 100.
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += DETECTION_BUDGET_MS + 100));
    act(() => {
      result.current.runDetection();
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('600');
    expect(result.current.durationMs).toBe(600);
  });

  it('does not warn for a fast run', () => {
    const manager = createInputBufferManager();
    manager.write(TEXT);
    const { result } = renderHook(() => useDetection(registry, manager));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    act(() => {
      result.current.runDetection();
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('reset clears results, hasRun and duration', () => {
    const manager = createInputBufferManager();
    manager.write(TEXT);
    const { result } = renderHook(() => useDetection(registry, manager));
    act(() => {
      result.current.runDetection();
    });
    expect(result.current.hasRun).toBe(true);
    act(() => {
      result.current.reset();
    });
    expect(result.current.results).toEqual([]);
    expect(result.current.hasRun).toBe(false);
    expect(result.current.durationMs).toBeNull();
  });

  it('detects FM Abhaya first with the real registry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const real = await createLoader().loadAll();
    const manager = createInputBufferManager();
    manager.write('Y%S ,xld');
    const { result } = renderHook(() => useDetection(real, manager));
    let returned: ReturnType<typeof result.current.runDetection> = [];
    act(() => {
      returned = result.current.runDetection();
    });
    expect(returned.length).toBeGreaterThan(0);
    expect(returned[0].displayName).toMatch(/FM Abhaya/i);
  });
});
