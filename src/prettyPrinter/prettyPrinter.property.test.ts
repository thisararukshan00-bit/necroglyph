// Feature: necroglyph, Property 1: Pretty Printer UTF-8 round-trip
// Validates: Requirements 5.6, 9.6
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { serialise } from './prettyPrinter';

const decoder = new TextDecoder('utf-8', { fatal: true });

const sinhalaString = fc
  .array(
    fc.oneof(
      { arbitrary: fc.integer({ min: 0x0d80, max: 0x0dff }), weight: 8 },
      { arbitrary: fc.constant(0x200d), weight: 1 },
      { arbitrary: fc.constant(0x20), weight: 1 },
    ),
    { maxLength: 200 },
  )
  .map((cps) => String.fromCodePoint(...cps));

const utf8Len = (cp: number) => (cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4);

describe('Property 1: Pretty Printer UTF-8 round-trip', () => {
  it('round-trips any well-formed Unicode string', () => {
    fc.assert(
      fc.property(fc.fullUnicodeString(), (s) => {
        const r = serialise(s);
        expect(r.ok).toBe(true);
        if (r.ok) expect(decoder.decode(r.value)).toBe(s);
      }),
      { numRuns: 1000 },
    );
  });

  it('round-trips Sinhala-heavy strings', () => {
    fc.assert(
      fc.property(sinhalaString, (s) => {
        const r = serialise(s);
        expect(r.ok).toBe(true);
        if (r.ok) expect(decoder.decode(r.value)).toBe(s);
      }),
      { numRuns: 1000 },
    );
  });

  it('byte length equals the sum of per-code-point UTF-8 lengths', () => {
    fc.assert(
      fc.property(fc.fullUnicodeString(), (s) => {
        const r = serialise(s);
        expect(r.ok).toBe(true);
        if (r.ok) {
          const expected = Array.from(s).reduce((n, ch) => n + utf8Len(ch.codePointAt(0)!), 0);
          expect(r.value.length).toBe(expected);
        }
      }),
      { numRuns: 1000 },
    );
  });

  it('reports a lone surrogate with its code point index', () => {
    fc.assert(
      fc.property(
        fc.fullUnicodeString(),
        fc.integer({ min: 0xd800, max: 0xdfff }),
        fc.nat(),
        (s, unit, rawIdx) => {
          const cps = Array.from(s);
          const idx = rawIdx % (cps.length + 1);
          const prefix = cps.slice(0, idx).join('');
          const suffix = cps.slice(idx).join('');
          const input = prefix + String.fromCharCode(unit) + suffix;
          const r = serialise(input);
          expect(r.ok).toBe(false);
          if (!r.ok) {
            expect(r.error.kind).toBe('lone-surrogate');
            if (r.error.kind === 'lone-surrogate') {
              expect(r.error.position).toBe(Array.from(prefix).length);
            }
          }
        },
      ),
      { numRuns: 1000 },
    );
  });
});
