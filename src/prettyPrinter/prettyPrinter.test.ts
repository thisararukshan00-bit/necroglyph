import { describe, expect, it } from 'vitest';
import { MAX_CODE_POINTS, serialise } from './prettyPrinter';

function bytesOf(s: string): number[] {
  const r = serialise(s);
  if (!r.ok) throw new Error('expected ok');
  return Array.from(r.value);
}

describe('prettyPrinter.serialise', () => {
  it('serialises the empty string to an empty Uint8Array', () => {
    const r = serialise('');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Object.prototype.toString.call(r.value)).toBe('[object Uint8Array]');
      expect(r.value.length).toBe(0);
    }
  });

  it('serialises ASCII exactly', () => {
    expect(bytesOf('Hello')).toEqual([0x48, 0x65, 0x6c, 0x6c, 0x6f]);
  });

  it('serialises multi-byte code points', () => {
    expect(bytesOf('é')).toEqual([0xc3, 0xa9]);
    expect(bytesOf('\u0DC1')).toEqual([0xe0, 0xb7, 0x81]);
    expect(bytesOf('\u{1F600}')).toEqual([0xf0, 0x9f, 0x98, 0x80]);
    expect(bytesOf('\u200D')).toEqual([0xe2, 0x80, 0x8d]);
  });

  it('round-trips a Sinhala string with ZWJ', () => {
    const s = 'ශ්\u200Dරී ලංකාව';
    const r = serialise(s);
    expect(r.ok).toBe(true);
    if (r.ok) expect(new TextDecoder().decode(r.value)).toBe(s);
  });

  it.each([
    ['lone high surrogate', '\uD800', 0],
    ['lone low surrogate', '\uDC00', 0],
    ['high surrogate followed by a', '\uD800a', 0],
    ['lone low surrogate after a pair', '\u{1F600}\uDC00', 1],
  ])('rejects %s', (_name, input, position) => {
    const r = serialise(input);
    expect(r).toEqual({ ok: false, error: { kind: 'lone-surrogate', position } });
  });

  it('rejects strings over MAX_CODE_POINTS', () => {
    const r = serialise('a'.repeat(MAX_CODE_POINTS + 1));
    expect(r).toEqual({ ok: false, error: { kind: 'too-long', length: MAX_CODE_POINTS + 1 } });
  }, 20000);

  it('accepts exactly MAX_CODE_POINTS characters', () => {
    const r = serialise('a'.repeat(MAX_CODE_POINTS));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.length).toBe(MAX_CODE_POINTS);
  }, 20000);

  it('returns no value on error', () => {
    const r = serialise('\uD800');
    expect(r.ok).toBe(false);
    expect('value' in r).toBe(false);
  });
});
