import type { ConversionResult, LanguagePack } from '../languagePacks/types';

const NEUTRAL = /^(?:\p{White_Space}|\p{P}|[0-9]|\u200D|\u200C)$/u;

/**
 * True when the conversion left the text unchanged AND the text already looks
 * like the pack's Unicode script: output === input, at least one code point
 * lies inside `pack.expectedUnicodeBlocks`, and every code point is inside
 * those blocks, or is whitespace, punctuation, ZWJ/ZWNJ or an ASCII digit.
 * Any other character (e.g. an ASCII letter) means the text is not purely
 * the target script, so the result is false.
 */
export function looksAlreadyUnicode(input: string, output: string, pack: LanguagePack): boolean {
  if (output !== input) return false;
  const blocks = pack.expectedUnicodeBlocks;
  let inBlock = false;
  for (const ch of input) {
    const cp = ch.codePointAt(0)!;
    if (blocks.some((b) => cp >= b.start && cp <= b.end)) {
      inBlock = true;
    } else if (!NEUTRAL.test(ch)) {
      return false;
    }
  }
  return inBlock;
}

/**
 * Download file name (Req 5.4): `output.txt` when absent/empty, otherwise the
 * source name with its last extension replaced by `.txt`. Path separators
 * are stripped (only the base name is kept).
 */
export function downloadFileName(sourceFileName?: string): string {
  if (!sourceFileName) return 'output.txt';
  const base = sourceFileName.split(/[\\/]/).pop() ?? '';
  if (base === '') return 'output.txt';
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  return `${stem}.txt`;
}

/** Characters actually converted: charCount - unmatchedCount. */
export function convertedCount(r: ConversionResult): number {
  return r.charCount - r.unmatchedCount;
}
