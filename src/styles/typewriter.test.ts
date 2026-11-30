import { afterEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  REVEAL_FADE_MS,
  playTypewriterClick,
  prefersReducedMotion,
  revealPlan,
  revealStepMs,
  revealTotalMs,
} from './typewriter';

function fakeCtx(state: string) {
  const osc = {
    type: '',
    frequency: { setValueAtTime: vi.fn() },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
  const gain = {
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
  };
  const ctx = {
    state,
    currentTime: 1,
    destination: {},
    createOscillator: vi.fn(() => osc),
    createGain: vi.fn(() => gain),
  };
  return { ctx: ctx as unknown as AudioContext, osc, raw: ctx };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('revealPlan', () => {
  it('**Validates: Requirements 7.3** total incl. fade <= 3000ms, step >= 20ms, all chars revealed', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 200_000 }), (n) => {
        const p = revealPlan(n);
        expect(revealTotalMs(p)).toBeLessThanOrEqual(3000);
        if (p.steps > 1) expect(p.stepMs).toBeGreaterThanOrEqual(20);
        expect(p.steps * p.charsPerStep).toBeGreaterThanOrEqual(n);
      }),
      { numRuns: 1000 },
    );
  });
  it('REVEAL_FADE_MS equals the .char-reveal animation duration in theme.css', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/theme.css'), 'utf8');
    const m = /char-reveal\s+(\d+)ms/.exec(css);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBe(REVEAL_FADE_MS);
  });
  it('returns zeros for empty output', () => {
    expect(revealPlan(0)).toEqual({ stepMs: 0, steps: 0, charsPerStep: 0 });
  });
});

describe('revealStepMs', () => {
  it('matches the spec formula', () => {
    expect(revealStepMs(0)).toBe(0);
    expect(revealStepMs(1)).toBe(3000);
    expect(revealStepMs(150)).toBe(20);
    expect(revealStepMs(10000)).toBe(20);
  });
});

describe('prefersReducedMotion', () => {
  it('reflects matchMedia', () => {
    expect(prefersReducedMotion({ matchMedia: () => ({ matches: true }) } as unknown as Window)).toBe(true);
    expect(prefersReducedMotion({ matchMedia: () => ({ matches: false }) } as unknown as Window)).toBe(false);
  });
  it('is false when matchMedia is missing', () => {
    expect(prefersReducedMotion({} as unknown as Window)).toBe(false);
    expect(prefersReducedMotion(undefined)).toBe(false);
  });
});

describe('unlockAudio', () => {
  function stubCtor(state: string) {
    const resume = vi.fn(async () => undefined);
    class FakeAudioContext {
      state = state;
      resume = resume;
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);
    return resume;
  }
  async function freshUnlock() {
    vi.resetModules();
    return (await import('./typewriter')).unlockAudio;
  }
  it('resumes a suspended context once', async () => {
    const resume = stubCtor('suspended');
    const unlockAudio = await freshUnlock();
    await unlockAudio();
    expect(resume).toHaveBeenCalledTimes(1);
  });
  it('does not resume a running context', async () => {
    const resume = stubCtor('running');
    const unlockAudio = await freshUnlock();
    await unlockAudio();
    expect(resume).not.toHaveBeenCalled();
  });
  it('resolves without throwing when Web Audio is unavailable', async () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    const unlockAudio = await freshUnlock();
    await expect(unlockAudio()).resolves.toBeUndefined();
  });
});

describe('playTypewriterClick', () => {
  it('does not throw without AudioContext', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    expect(() => playTypewriterClick()).not.toThrow();
  });
  it('does nothing when context is suspended', () => {
    const { ctx, raw } = fakeCtx('suspended');
    playTypewriterClick(ctx);
    expect(raw.createOscillator).not.toHaveBeenCalled();
  });
  it('starts a source and stops within 0.1 s when running', () => {
    const { ctx, osc } = fakeCtx('running');
    playTypewriterClick(ctx);
    expect(osc.start).toHaveBeenCalledTimes(1);
    const stopAt = osc.stop.mock.calls[0][0] as number;
    expect(stopAt - 1).toBeLessThanOrEqual(0.1);
  });
  it('does nothing under reduced motion', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const { ctx, raw } = fakeCtx('running');
    playTypewriterClick(ctx);
    expect(raw.createOscillator).not.toHaveBeenCalled();
  });
});
