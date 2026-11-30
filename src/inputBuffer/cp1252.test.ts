/**
 * Unit tests for decodeCP1252.
 * Requirements: 1.5, 2.2
 */
import { describe, it, expect } from 'vitest';
import { decodeCP1252 } from './cp1252';

describe('decodeCP1252', () => {
  // ── Core specification cases ──────────────────────────────────────────────

  it('passes ASCII bytes through unchanged (number[])', () => {
    const ascii = Array.from({ length: 128 }, (_, i) => i);
    const result = decodeCP1252(ascii);
    const expected = ascii.map((b) => String.fromCodePoint(b)).join('');
    expect(result).toBe(expected);
  });

  it('passes ASCII bytes through unchanged (Uint8Array)', () => {
    const ascii = Uint8Array.from(Array.from({ length: 128 }, (_, i) => i));
    const result = decodeCP1252(ascii);
    const expected = Array.from({ length: 128 }, (_, i) =>
      String.fromCodePoint(i),
    ).join('');
    expect(result).toBe(expected);
  });

  it('decodes 0x80 → U+20AC (€ EURO SIGN)', () => {
    expect(decodeCP1252([0x80])).toBe('\u20AC');
  });

  it('decodes 0x9F → U+0178 (Ÿ LATIN CAPITAL LETTER Y WITH DIAERESIS)', () => {
    expect(decodeCP1252([0x9f])).toBe('\u0178');
  });

  it('decodes 0xA0 → U+00A0 (non-breaking space)', () => {
    expect(decodeCP1252([0xa0])).toBe('\u00A0');
  });

  it('decodes 0xFF → U+00FF (ÿ LATIN SMALL LETTER Y WITH DIAERESIS)', () => {
    expect(decodeCP1252([0xff])).toBe('\u00FF');
  });

  it('round-trips a mixed byte array (ASCII + 0x80–0x9F + 0xA0–0xFF)', () => {
    // ASCII 'Hi', euro sign (0x80), curved left quote (0x91), non-breaking space (0xA0), ÿ (0xFF)
    const bytes = [0x48, 0x69, 0x80, 0x91, 0xa0, 0xff];
    const result = decodeCP1252(bytes);
    expect(result).toBe('Hi\u20AC\u2018\u00A0\u00FF');
  });

  // ── Undefined bytes → U+FFFD ──────────────────────────────────────────────

  it.each([
    [0x81, 'undefined byte 0x81'],
    [0x8d, 'undefined byte 0x8D'],
    [0x8f, 'undefined byte 0x8F'],
    [0x90, 'undefined byte 0x90'],
    [0x9d, 'undefined byte 0x9D'],
  ])('decodes %i (%s) → U+FFFD (replacement character)', (byte) => {
    expect(decodeCP1252([byte])).toBe('\uFFFD');
  });

  // ── Typographic characters used in legacy documents ───────────────────────

  it('decodes 0x91 → U+2018 (\u2018 LEFT SINGLE QUOTATION MARK)', () => {
    expect(decodeCP1252([0x91])).toBe('\u2018');
  });

  it('decodes 0x92 → U+2019 (\u2019 RIGHT SINGLE QUOTATION MARK)', () => {
    expect(decodeCP1252([0x92])).toBe('\u2019');
  });

  it('decodes 0x96 → U+2013 (– EN DASH)', () => {
    expect(decodeCP1252([0x96])).toBe('\u2013');
  });

  it('decodes 0x97 → U+2014 (— EM DASH)', () => {
    expect(decodeCP1252([0x97])).toBe('\u2014');
  });

  // ── Edge cases ────────────────────────────────────────────────────────────

  it('returns empty string for empty number[] input', () => {
    expect(decodeCP1252([])).toBe('');
  });

  it('returns empty string for empty Uint8Array input', () => {
    expect(decodeCP1252(new Uint8Array(0))).toBe('');
  });

  it('accepts Uint8Array input (same result as number[])', () => {
    const bytes = [0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x80, 0xa9]; // "Hello" + € + ©
    expect(decodeCP1252(Uint8Array.from(bytes))).toBe(decodeCP1252(bytes));
  });

  it('decodes 0x7F → U+007F (DEL — upper ASCII boundary)', () => {
    expect(decodeCP1252([0x7f])).toBe(String.fromCodePoint(0x7f));
  });
});
