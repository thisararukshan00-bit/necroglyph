import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHANGE_DEBOUNCE_MS,
  MAX_INPUT_CHARS,
  createInputBufferManager,
} from './inputBufferManager';

const hasLoneSurrogate = (s: string): boolean =>
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

describe('inputBufferManager writes', () => {
  it('accepts text below the limit and appends in order', () => {
    const m = createInputBufferManager();
    expect(m.write('hello')).toEqual({ accepted: 'hello', rejected: false });
    expect(m.read()).toBe('hello');
    expect(m.charCount()).toBe(5);
    m.write(' world');
    m.write('!');
    expect(m.read()).toBe('hello world!');
    expect(m.charCount()).toBe(12);
  });

  it('accepts a write that exactly reaches the limit, then rejects further input', () => {
    const m = createInputBufferManager();
    const full = 'a'.repeat(MAX_INPUT_CHARS);
    const r = m.write(full);
    expect(r.accepted).toBe(full);
    expect(r.rejected).toBe(false);
    expect(m.charCount()).toBe(MAX_INPUT_CHARS);
    expect(m.write('x')).toEqual({ accepted: '', rejected: true });
    expect(m.charCount()).toBe(MAX_INPUT_CHARS);
    expect(m.read()).toBe(full);
  });

  it('truncates a write that exceeds the limit', () => {
    const m = createInputBufferManager();
    m.write('a'.repeat(MAX_INPUT_CHARS - 5));
    const r = m.write('0123456789');
    expect(r).toEqual({ accepted: '01234', rejected: true });
    expect(m.charCount()).toBe(MAX_INPUT_CHARS);
    expect(m.read().endsWith('a01234')).toBe(true);
  });

  it('counts surrogate pairs as one and never splits them', () => {
    const m = createInputBufferManager();
    m.write('😀');
    expect(m.charCount()).toBe(1);
    const m2 = createInputBufferManager();
    m2.write('a'.repeat(MAX_INPUT_CHARS - 1));
    const r = m2.write('😀😀');
    expect(r).toEqual({ accepted: '😀', rejected: true });
    expect(m2.charCount()).toBe(MAX_INPUT_CHARS);
    expect(hasLoneSurrogate(m2.read())).toBe(false);
  });
});

describe('inputBufferManager no normalisation (Req 1.4)', () => {
  const samples: Record<string, string> = {
    'leading/trailing/multiple spaces': '  a   b  ',
    tabs: '\ta\t\tb\t',
    'CRLF': 'line1\r\nline2\r\n',
    NBSP: 'a\u00A0b',
    ZWJ: 'a\u200Db',
    'NFD e + acute': 'e\u0301',
    'NFC e-acute': 'é',
    'FM Abhaya sample': '› ,xldj',
    'emoji and multi-byte': '😀 👨‍👩‍👧 日本語 සිංහල',
  };
  for (const [name, input] of Object.entries(samples)) {
    it(`stores ${name} exactly`, () => {
      const m = createInputBufferManager();
      expect(m.write(input).accepted).toBe(input);
      expect(m.read()).toBe(input);
    });
  }

  it('keeps NFD and NFC distinct', () => {
    const m = createInputBufferManager();
    m.write('e\u0301');
    expect(m.read()).not.toBe('é');
    expect(m.charCount()).toBe(2);
  });
});

describe('inputBufferManager font hint (Req 2.4)', () => {
  it('stores, keeps, replaces and resets the hint', () => {
    const m = createInputBufferManager();
    expect(m.getFontHint()).toBeUndefined();
    m.write('a', 'FM Abhaya');
    expect(m.getFontHint()).toBe('FM Abhaya');
    m.write('b');
    expect(m.getFontHint()).toBe('FM Abhaya');
    m.write('c', 'DL-Manel');
    expect(m.getFontHint()).toBe('DL-Manel');
    m.clear();
    expect(m.getFontHint()).toBeUndefined();
  });
});

describe('inputBufferManager clear', () => {
  it('empties the buffer and supports replace flow', () => {
    const m = createInputBufferManager();
    m.write('old text');
    m.clear();
    expect(m.read()).toBe('');
    expect(m.charCount()).toBe(0);
    m.write('old');
    m.clear();
    m.write('new');
    expect(m.read()).toBe('new');
    expect(m.charCount()).toBe(3);
  });
});

describe('inputBufferManager notifications (Req 1.2)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounce is under 100 ms', () => {
    expect(CHANGE_DEBOUNCE_MS).toBeLessThan(100);
  });

  it('notifies once with current text after the debounce, not before', () => {
    const m = createInputBufferManager();
    const l = vi.fn();
    m.subscribe(l);
    m.write('abc');
    vi.advanceTimersByTime(CHANGE_DEBOUNCE_MS - 1);
    expect(l).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(l).toHaveBeenCalledTimes(1);
    expect(l).toHaveBeenCalledWith('abc');
  });

  it('coalesces a burst of writes into one notification with the final text', () => {
    const m = createInputBufferManager();
    const l = vi.fn();
    m.subscribe(l);
    m.write('a');
    m.write('b');
    m.write('c');
    vi.advanceTimersByTime(CHANGE_DEBOUNCE_MS * 2);
    expect(l).toHaveBeenCalledTimes(1);
    expect(l).toHaveBeenCalledWith('abc');
  });

  it('stops notifying after unsubscribe', () => {
    const m = createInputBufferManager();
    const l = vi.fn();
    const off = m.subscribe(l);
    off();
    m.write('a');
    vi.advanceTimersByTime(CHANGE_DEBOUNCE_MS * 2);
    expect(l).not.toHaveBeenCalled();
  });

  it('does not notify for a fully rejected write', () => {
    const m = createInputBufferManager();
    m.write('a'.repeat(MAX_INPUT_CHARS));
    vi.advanceTimersByTime(CHANGE_DEBOUNCE_MS * 2);
    const l = vi.fn();
    m.subscribe(l);
    expect(m.write('x').accepted).toBe('');
    vi.advanceTimersByTime(CHANGE_DEBOUNCE_MS * 2);
    expect(l).not.toHaveBeenCalled();
  });

  it('does not notify when clearing an already empty buffer', () => {
    const m = createInputBufferManager();
    const l = vi.fn();
    m.subscribe(l);
    m.clear();
    vi.advanceTimersByTime(CHANGE_DEBOUNCE_MS * 2);
    expect(l).not.toHaveBeenCalled();
  });
});

describe('inputBufferManager independence', () => {
  it('does not share state between managers', () => {
    const a = createInputBufferManager();
    const b = createInputBufferManager();
    a.write('only a', 'FM Abhaya');
    expect(b.read()).toBe('');
    expect(b.charCount()).toBe(0);
    expect(b.getFontHint()).toBeUndefined();
  });
});
