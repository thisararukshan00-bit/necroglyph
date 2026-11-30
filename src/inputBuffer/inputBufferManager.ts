import type { WriteResult } from '../languagePacks/types';

/** Maximum buffer size, measured in Unicode code points (Req 1.3). */
export const MAX_INPUT_CHARS = 500_000;

/** Delay before change listeners are notified; must stay under 100 ms (Req 1.2). */
export const CHANGE_DEBOUNCE_MS = 50;

export interface InputBufferManager {
  /**
   * Appends `text` to the buffer exactly as given (no normalisation, trimming,
   * whitespace collapsing or newline conversion; Req 1.4).
   * Characters are Unicode code points, so a surrogate pair counts as one.
   * If the buffer would exceed MAX_INPUT_CHARS, only the leading code points that
   * fit are stored (never splitting a surrogate pair) and `rejected` is true.
   * If `fontHint` is not undefined it replaces the stored hint; otherwise the
   * existing hint is kept (Req 2.4).
   * To REPLACE content (file upload, Req 2.2/2.3), call `clear()` then `write()`.
   */
  write(text: string, fontHint?: string): WriteResult;
  /** Empties the buffer and count and resets the font hint to undefined. */
  clear(): void;
  /** Returns the current buffer text. */
  read(): string;
  /** Returns the stored font hint, if any. */
  getFontHint(): string | undefined;
  /** Returns the buffer length in code points (running count, O(1)). */
  charCount(): number;
  /**
   * Registers a listener called with the current text, once per burst of
   * changes, CHANGE_DEBOUNCE_MS after the last change. Returns an unsubscribe function.
   */
  subscribe(listener: (text: string) => void): () => void;
}

/** Creates an independent input buffer manager (no shared global state). */
export function createInputBufferManager(): InputBufferManager {
  let chunks: string[] = [];
  let text = '';
  let count = 0;
  let fontHint: string | undefined;
  const listeners = new Set<(text: string) => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function scheduleNotify(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      const current = read();
      for (const l of [...listeners]) l(current);
    }, CHANGE_DEBOUNCE_MS);
  }

  function read(): string {
    if (chunks.length > 0) {
      text += chunks.join('');
      chunks = [];
    }
    return text;
  }

  return {
    write(input: string, hint?: string): WriteResult {
      if (hint !== undefined) fontHint = hint;
      const remaining = MAX_INPUT_CHARS - count;
      let accepted = input;
      let added: number;
      let rejected = false;

      if (input.length <= remaining) {
        // UTF-16 length bounds code point count, so it certainly fits.
        added = 0;
        for (const _ of input) added++;
      } else {
        added = 0;
        let end = 0;
        for (const cp of input) {
          if (added === remaining) {
            rejected = true;
            break;
          }
          added++;
          end += cp.length;
        }
        if (rejected) accepted = input.slice(0, end);
      }

      if (accepted.length > 0) {
        chunks.push(accepted);
        count += added;
        scheduleNotify();
      }
      return { accepted, rejected };
    },

    clear(): void {
      const changed = count > 0 || fontHint !== undefined;
      chunks = [];
      text = '';
      count = 0;
      fontHint = undefined;
      if (changed) scheduleNotify();
    },

    read,
    getFontHint: () => fontHint,
    charCount: () => count,

    subscribe(listener: (text: string) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
