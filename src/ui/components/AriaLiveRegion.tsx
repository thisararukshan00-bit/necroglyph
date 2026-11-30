import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';

export type Politeness = 'polite' | 'assertive';

/** Delay between clearing a region and writing the new text. */
const REANNOUNCE_DELAY_MS = 50;

/**
 * State hook backing {@link AriaLiveRegion}.
 *
 * Repeating the same message must be announced again. Screen readers only
 * react when the region content changes, so `announce` first clears the
 * region and sets the new text after a short timeout (next tick).
 *
 * Callers announcing errors should prefix the message with
 * `strings.announce.errorPrefix` themselves; this module holds no copy.
 */
export function useAnnouncer(): {
  polite: string;
  assertive: string;
  announce: (message: string, politeness?: Politeness) => void;
  clear: () => void;
} {
  const [polite, setPolite] = useState('');
  const [assertive, setAssertive] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const cancel = () => {
    if (timer.current !== undefined) {
      clearTimeout(timer.current);
      timer.current = undefined;
    }
  };

  useEffect(() => cancel, []);

  const announce = useCallback(
    (message: string, politeness: Politeness = 'polite') => {
      cancel();
      setPolite('');
      setAssertive('');
      timer.current = setTimeout(() => {
        timer.current = undefined;
        if (politeness === 'assertive') setAssertive(message);
        else setPolite(message);
      }, REANNOUNCE_DELAY_MS);
    },
    [],
  );

  const clear = useCallback(() => {
    cancel();
    setPolite('');
    setAssertive('');
  }, []);

  return { polite, assertive, announce, clear };
}

/** Standard sr-only pattern: hidden visually, still exposed to assistive tech. */
const srOnly: CSSProperties = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  margin: '-1px',
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
};

/**
 * Two always-rendered, visually hidden live regions so assistive tech
 * registers them before their content changes.
 */
export function AriaLiveRegion({
  polite,
  assertive,
}: {
  polite: string;
  assertive: string;
}) {
  return (
    <>
      <div aria-live="polite" role="status" aria-atomic="true" style={srOnly}>
        {polite}
      </div>
      <div aria-live="assertive" role="alert" aria-atomic="true" style={srOnly}>
        {assertive}
      </div>
    </>
  );
}
