/**
 * Typewriter reveal timing and sound helpers (Req 7.3, 7.4, 7.5, 7.8).
 * Pure and framework-free; no audio files, Web Audio only.
 */

/** Maximum total reveal duration in milliseconds. */
export const MAX_REVEAL_MS = 3000;
/** Minimum delay between reveal steps in milliseconds. */
export const MIN_STEP_MS = 20;

/**
 * Duration of the per-character fade in milliseconds. Must equal the
 * `.char-reveal` animation duration in theme.css (checked by a test).
 */
export const REVEAL_FADE_MS = 120;

/**
 * The spec's per-character delay formula: max(20, floor(3000 / length)).
 * Returns 0 for empty output. This is NOT the schedule: it exceeds 3 s above
 * 150 characters; use {@link revealPlan} for a schedule that respects the cap.
 */
export function revealStepMs(outputLength: number): number {
  if (outputLength < 1) return 0;
  return Math.max(MIN_STEP_MS, Math.floor(MAX_REVEAL_MS / outputLength));
}

/**
 * Reveal schedule. Step i starts at i * stepMs, so the whole reveal, including
 * the last character's fade, ends at (steps - 1) * stepMs + REVEAL_FADE_MS,
 * which never exceeds MAX_REVEAL_MS. stepMs is at least MIN_STEP_MS whenever
 * there is more than one step; a single step reveals everything at once and
 * has stepMs 0. Long outputs reveal several code points per step.
 */
export function revealPlan(outputLength: number): {
  stepMs: number;
  steps: number;
  charsPerStep: number;
} {
  if (outputLength < 1) return { stepMs: 0, steps: 0, charsPerStep: 0 };
  const budget = MAX_REVEAL_MS - REVEAL_FADE_MS;
  const steps = Math.min(outputLength, Math.floor(budget / MIN_STEP_MS) + 1);
  const stepMs = steps <= 1 ? 0 : Math.max(MIN_STEP_MS, Math.floor(budget / (steps - 1)));
  const charsPerStep = Math.ceil(outputLength / steps);
  return { stepMs, steps, charsPerStep };
}

/** Total reveal time in ms including the last character's fade; 0 for an empty plan. */
export function revealTotalMs(plan: { stepMs: number; steps: number }): number {
  return plan.steps === 0 ? 0 : (plan.steps - 1) * plan.stepMs + REVEAL_FADE_MS;
}

/** True when the user prefers reduced motion; false if matchMedia is unavailable. */
export function prefersReducedMotion(
  win: Pick<Window, 'matchMedia'> | undefined = typeof window !== 'undefined' ? window : undefined,
): boolean {
  try {
    if (!win || typeof win.matchMedia !== 'function') return false;
    return win.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

let sharedContext: AudioContext | undefined;

function getContext(): AudioContext | undefined {
  if (sharedContext) return sharedContext;
  const Ctor: typeof AudioContext | undefined =
    typeof globalThis !== 'undefined'
      ? ((globalThis as unknown as { AudioContext?: typeof AudioContext }).AudioContext ??
        (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;
  if (!Ctor) return undefined;
  sharedContext = new Ctor();
  return sharedContext;
}

/**
 * Creates the shared AudioContext lazily and resumes it if suspended.
 * Call ONLY from a user-gesture handler (the convert click); playTypewriterClick
 * never calls resume itself. Never throws; no-op without Web Audio.
 */
export async function unlockAudio(): Promise<void> {
  try {
    const audio = getContext();
    if (audio && audio.state === 'suspended') await audio.resume();
  } catch {
    // Ignore: audio is optional.
  }
}

/**
 * Plays a short (~40 ms) square-wave click with exponential gain decay.
 * No-op under reduced motion, without Web Audio, or unless the context is
 * 'running' (never calls resume). Never throws.
 */
export function playTypewriterClick(ctx?: AudioContext): void {
  try {
    if (prefersReducedMotion()) return;
    const audio = ctx ?? getContext();
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime;
    const duration = 0.04;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(900, now);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration);
  } catch {
    // Audio failures must never surface.
  }
}
