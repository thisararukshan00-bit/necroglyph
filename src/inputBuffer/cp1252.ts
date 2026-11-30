/**
 * CP1252 (Windows-1252) decoder.
 *
 * Builds a 256-entry lookup table once at module load time:
 *   0x00–0x7F → identical Unicode code point (ASCII pass-through)
 *   0x80–0x9F → CP1252 special-character table (differs from ISO-8859-1)
 *   0xA0–0xFF → U+00A0–U+00FF (Latin-1 supplement)
 *
 * Requirements: 1.5, 2.2
 */

/** CP1252 special-character overrides for bytes 0x80–0x9F. */
const CP1252_OVERRIDES: ReadonlyArray<number> = [
  0x20ac, // 0x80 → € (EURO SIGN)
  0xfffd, // 0x81 → undefined — replacement character
  0x201a, // 0x82 → ‚ (SINGLE LOW-9 QUOTATION MARK)
  0x0192, // 0x83 → ƒ (LATIN SMALL LETTER F WITH HOOK)
  0x201e, // 0x84 → „ (DOUBLE LOW-9 QUOTATION MARK)
  0x2026, // 0x85 → … (HORIZONTAL ELLIPSIS)
  0x2020, // 0x86 → † (DAGGER)
  0x2021, // 0x87 → ‡ (DOUBLE DAGGER)
  0x02c6, // 0x88 → ˆ (MODIFIER LETTER CIRCUMFLEX ACCENT)
  0x2030, // 0x89 → ‰ (PER MILLE SIGN)
  0x0160, // 0x8A → Š (LATIN CAPITAL LETTER S WITH CARON)
  0x2039, // 0x8B → ‹ (SINGLE LEFT-POINTING ANGLE QUOTATION MARK)
  0x0152, // 0x8C → Œ (LATIN CAPITAL LIGATURE OE)
  0xfffd, // 0x8D → undefined
  0x017d, // 0x8E → Ž (LATIN CAPITAL LETTER Z WITH CARON)
  0xfffd, // 0x8F → undefined
  0xfffd, // 0x90 → undefined
  0x2018, // 0x91 → ' (LEFT SINGLE QUOTATION MARK)
  0x2019, // 0x92 → ' (RIGHT SINGLE QUOTATION MARK)
  0x201c, // 0x93 → " (LEFT DOUBLE QUOTATION MARK)
  0x201d, // 0x94 → " (RIGHT DOUBLE QUOTATION MARK)
  0x2022, // 0x95 → • (BULLET)
  0x2013, // 0x96 → – (EN DASH)
  0x2014, // 0x97 → — (EM DASH)
  0x02dc, // 0x98 → ˜ (SMALL TILDE)
  0x2122, // 0x99 → ™ (TRADE MARK SIGN)
  0x0161, // 0x9A → š (LATIN SMALL LETTER S WITH CARON)
  0x203a, // 0x9B → › (SINGLE RIGHT-POINTING ANGLE QUOTATION MARK)
  0x0153, // 0x9C → œ (LATIN SMALL LIGATURE OE)
  0xfffd, // 0x9D → undefined
  0x017e, // 0x9E → ž (LATIN SMALL LETTER Z WITH CARON)
  0x0178, // 0x9F → Ÿ (LATIN CAPITAL LETTER Y WITH DIAERESIS)
];

/** Full 256-entry lookup table: index = CP1252 byte, value = Unicode code point. */
const CP1252_TABLE: ReadonlyArray<number> = (() => {
  const table: number[] = new Array<number>(256);

  // 0x00–0x7F: ASCII pass-through
  for (let i = 0; i <= 0x7f; i++) {
    table[i] = i;
  }

  // 0x80–0x9F: CP1252 special characters
  for (let i = 0; i < CP1252_OVERRIDES.length; i++) {
    table[0x80 + i] = CP1252_OVERRIDES[i]!;
  }

  // 0xA0–0xFF: Latin-1 supplement (identity mapping)
  for (let i = 0xa0; i <= 0xff; i++) {
    table[i] = i;
  }

  return table;
})();

/**
 * Decode a CP1252-encoded byte sequence to a Unicode string.
 *
 * Uses a pre-built 256-entry lookup table for O(1) per-byte decoding.
 * Avoids `TextDecoder('windows-1252')` which is not reliably available
 * in all test environments.
 */
export function decodeCP1252(bytes: Uint8Array | number[]): string {
  const codePoints: number[] = new Array<number>(bytes.length);

  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]! & 0xff; // clamp to byte range
    codePoints[i] = CP1252_TABLE[byte]!;
  }

  // Build string in chunks to avoid stack overflow on very large inputs.
  const CHUNK = 4096;
  let result = '';
  for (let i = 0; i < codePoints.length; i += CHUNK) {
    result += String.fromCodePoint(...codePoints.slice(i, i + CHUNK));
  }
  return result;
}
