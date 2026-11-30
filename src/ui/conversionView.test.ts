import { describe, it, expect } from 'vitest';
import { looksAlreadyUnicode, downloadFileName, convertedCount } from './conversionView';
import type { LanguagePack } from '../languagePacks/types';

const pack = { expectedUnicodeBlocks: [{ start: 0x0d80, end: 0x0dff }] } as unknown as LanguagePack;

describe('looksAlreadyUnicode', () => {
  it('is true for Sinhala with spaces, ZWJ, punctuation and digits when unchanged', () => {
    const s = 'ශ්\u200Dරී ලංකා, 2024.\n';
    expect(looksAlreadyUnicode(s, s, pack)).toBe(true);
  });
  it('is false when output differs', () => {
    expect(looksAlreadyUnicode('ලංකා', 'ලංකාx', pack)).toBe(false);
  });
  it('is false with ASCII letters', () => {
    expect(looksAlreadyUnicode('ලංකා abc', 'ලංකා abc', pack)).toBe(false);
  });
  it('is false with no block code point', () => {
    expect(looksAlreadyUnicode('123 ,.', '123 ,.', pack)).toBe(false);
    expect(looksAlreadyUnicode('', '', pack)).toBe(false);
  });
});

describe('downloadFileName', () => {
  it.each([
    [undefined, 'output.txt'],
    ['', 'output.txt'],
    ['doc.docx', 'doc.txt'],
    ['notes.txt', 'notes.txt'],
    ['README', 'README.txt'],
    ['a.b.docx', 'a.b.txt'],
    ['C:\\x\\y\\doc.docx', 'doc.txt'],
    ['/tmp/dir/doc.docx', 'doc.txt'],
    ['dir/', 'output.txt'],
  ])('%s -> %s', (src, expected) => {
    expect(downloadFileName(src)).toBe(expected);
  });
});

describe('convertedCount', () => {
  it('is charCount minus unmatchedCount', () => {
    expect(convertedCount({ unicodeOutput: '', charCount: 1500, unmatchedCount: 2, unmatchedGlyphs: [] })).toBe(1498);
  });
});
