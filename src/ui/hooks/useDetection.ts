import { useCallback, useState } from 'react';
import { detect } from '../../detector/detector';
import type { LanguagePackRegistry } from '../../languagePacks/loader';
import type { DetectionResult } from '../../languagePacks/types';
import type { InputBufferManager } from '../../inputBuffer/inputBufferManager';

/** Detection time target in milliseconds (Req 3.4). */
export const DETECTION_BUDGET_MS = 500;

export interface UseDetection {
  results: DetectionResult[];
  hasRun: boolean;
  durationMs: number | null;
  detecting: boolean;
  runDetection: () => DetectionResult[];
  reset: () => void;
}

export function useDetection(
  registry: LanguagePackRegistry | null,
  manager: InputBufferManager,
): UseDetection {
  const [results, setResults] = useState<DetectionResult[]>([]);
  const [hasRun, setHasRun] = useState(false);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  // The detector is synchronous, so this is practically never observed as true
  // by a render. It is exposed so the UI can show a busy state if detection
  // ever becomes asynchronous.
  const [detecting, setDetecting] = useState(false);

  const runDetection = useCallback((): DetectionResult[] => {
    // Registry still loading: nothing to detect against.
    if (registry === null) return [];
    setDetecting(true);
    const input = manager.read();
    const fontHint = manager.getFontHint();
    const start = performance.now();
    const found = detect(input, registry, fontHint);
    const elapsed = performance.now() - start;
    // The 500 ms limit is a performance target, not a correctness condition,
    // so exceeding it is reported with a warning rather than an error.
    if (elapsed > DETECTION_BUDGET_MS) {
      console.warn(
        `[detection] took ${Math.round(elapsed)} ms (budget ${DETECTION_BUDGET_MS} ms) for ${input.length} chars`,
      );
    }
    setResults(found);
    setDurationMs(elapsed);
    setHasRun(true);
    setDetecting(false);
    return found;
  }, [registry, manager]);

  const reset = useCallback((): void => {
    setResults([]);
    setHasRun(false);
    setDurationMs(null);
    setDetecting(false);
  }, []);

  return { results, hasRun, durationMs, detecting, runDetection, reset };
}
