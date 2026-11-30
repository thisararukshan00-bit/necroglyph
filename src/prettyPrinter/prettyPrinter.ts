import type { PrettyPrinterError, Result } from '../languagePacks/types';

/** Maximum number of Unicode code points accepted by `serialise`. */
export const MAX_CODE_POINTS = 10_000_000;

/**
 * Serialises a string to UTF-8 bytes. Pure; produces no bytes on error.
 *
 * - Scans UTF-16 units once, pairing high+low surrogates into one code point.
 * - A lone surrogate yields `lone-surrogate` with `position` = zero-based
 *   CODE POINT index (not UTF-16 unit index) of the offending surrogate.
 * - After the scan, if the code point count exceeds MAX_CODE_POINTS, yields
 *   `too-long` with `length` = the full code point count. A lone surrogate
 *   found during the scan takes precedence over `too-long`.
 */
export function serialise(unicode: string): Result<Uint8Array, PrettyPrinterError> {
  let count = 0;
  const n = unicode.length;
  for (let i = 0; i < n; i++) {
    const u = unicode.charCodeAt(i);
    if (u >= 0xd800 && u <= 0xdbff) {
      const next = i + 1 < n ? unicode.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        i++;
      } else {
        return { ok: false, error: { kind: 'lone-surrogate', position: count } };
      }
    } else if (u >= 0xdc00 && u <= 0xdfff) {
      return { ok: false, error: { kind: 'lone-surrogate', position: count } };
    }
    count++;
  }
  if (count > MAX_CODE_POINTS) {
    return { ok: false, error: { kind: 'too-long', length: count } };
  }
  return { ok: true, value: new TextEncoder().encode(unicode) };
}
