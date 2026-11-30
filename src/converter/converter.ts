/**
 * Converter: legacy-encoded text -> Unicode using a Pandukabhaya-style
 * two-stage language pack.
 *
 * Stages:
 *  1. Ordered rewrite rules (`pack.mappings.rules`). Scanning left to right by
 *     code point, the first rule (in declaration order) whose `legacy` matches
 *     at the cursor is applied; its `unicode` value is emitted (usually a
 *     legacy-form string that stage 2 converts) and the cursor advances by the
 *     length of `legacy`. If no rule matches, the code point is copied through.
 *  2. Longest-match substitution over the stage-1 output using one regex
 *     alternation of `combos` keys followed by `singles` keys, each group
 *     sorted by key length descending (stable), de-duplicated (combos win).
 *  3. `pack.postProcess` on the stage-2 output.
 *
 * Unmatched glyphs (Req 4.7): a stage-1 output code point not consumed by any
 * stage-2 match passes through unchanged. It is recorded only if it is
 * non-ASCII (> 0x7F), not Unicode white space and not Unicode punctuation.
 * `position` is the zero-based code point index in the ORIGINAL input.
 * Each stage-1 output code point carries the original index it came from
 * (its own index if copied through; the index of the first matched input code
 * point if produced by a rule). Unmatched code points are always copied
 * through, so their origin is exact.
 *
 * The function is pure and deterministic. Only a WeakMap cache of compiled
 * matchers is kept, keyed by pack identity; packs are never mutated.
 */
import type { ConversionResult, LanguagePack, UnmatchedGlyph } from '../languagePacks/types';

interface CompiledRule {
  legacy: number[];
  unicode: string;
}

interface Compiled {
  /** Rules indexed by first legacy code point, each list in declaration order. */
  rulesByFirst: Map<number, Array<{ order: number; rule: CompiledRule }>>;
  regex: RegExp | null;
  lookup: Map<string, string>;
}

const cache = new WeakMap<LanguagePack, Compiled>();

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compile(pack: LanguagePack): Compiled {
  const cached = cache.get(pack);
  if (cached) return cached;

  const rulesByFirst: Compiled['rulesByFirst'] = new Map();
  pack.mappings.rules.forEach((r, order) => {
    const legacy = Array.from(r.legacy).map((c) => c.codePointAt(0)!);
    if (legacy.length === 0) return;
    const list = rulesByFirst.get(legacy[0]);
    const entry = { order, rule: { legacy, unicode: r.unicode } };
    if (list) list.push(entry);
    else rulesByFirst.set(legacy[0], [entry]);
  });

  const lookup = new Map<string, string>();
  const keys: string[] = [];
  const addGroup = (group: Array<{ legacy: string; unicode: string }>): void => {
    const fresh: string[] = [];
    for (const r of group) {
      if (r.legacy.length === 0 || lookup.has(r.legacy)) continue;
      lookup.set(r.legacy, r.unicode);
      fresh.push(r.legacy);
    }
    // Array.prototype.sort is stable.
    fresh.sort((a, b) => Array.from(b).length - Array.from(a).length);
    keys.push(...fresh);
  };
  addGroup(pack.mappings.combos);
  addGroup(pack.mappings.singles);

  const regex = keys.length > 0 ? new RegExp(keys.map(escapeRegex).join('|'), 'gu') : null;
  const compiled: Compiled = { rulesByFirst, regex, lookup };
  cache.set(pack, compiled);
  return compiled;
}

const NOT_SILENT = /[^\p{White_Space}\p{P}]/u;

export function convert(input: string, pack: LanguagePack): ConversionResult {
  if (input.length === 0) {
    return { unicodeOutput: '', charCount: 0, unmatchedCount: 0, unmatchedGlyphs: [] };
  }
  const { rulesByFirst, regex, lookup } = compile(pack);
  const cps = Array.from(input).map((c) => c.codePointAt(0)!);
  const n = cps.length;

  // Stage 1
  const s1Parts: string[] = [];
  const s1Origin: number[] = []; // original index per stage-1 output code point
  let i = 0;
  while (i < n) {
    const cp = cps[i];
    let applied = false;
    const cands = rulesByFirst.get(cp);
    if (cands) {
      for (const { rule } of cands) {
        const L = rule.legacy;
        if (i + L.length > n) continue;
        let ok = true;
        for (let k = 1; k < L.length; k++) {
          if (cps[i + k] !== L[k]) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        s1Parts.push(rule.unicode);
        for (let k = 0; k < Array.from(rule.unicode).length; k++) s1Origin.push(i);
        i += L.length;
        applied = true;
        break;
      }
    }
    if (!applied) {
      s1Parts.push(String.fromCodePoint(cp));
      s1Origin.push(i);
      i++;
    }
  }
  const stage1 = s1Parts.join('');

  // Stage 2
  const unmatchedGlyphs: UnmatchedGlyph[] = [];
  const s2Parts: string[] = [];
  let cpIndex = 0; // code point index into stage-1 output
  let strIndex = 0; // UTF-16 index into stage1

  const passThrough = (segment: string): void => {
    if (segment.length === 0) return;
    s2Parts.push(segment);
    for (const ch of segment) {
      const code = ch.codePointAt(0)!;
      if (code > 0x7f && NOT_SILENT.test(ch)) {
        unmatchedGlyphs.push({ position: s1Origin[cpIndex], originalCodePoint: cps[s1Origin[cpIndex]] });
      }
      cpIndex++;
    }
  };

  if (regex) {
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(stage1)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      passThrough(stage1.slice(strIndex, m.index));
      s2Parts.push(lookup.get(m[0]) ?? m[0]);
      cpIndex += Array.from(m[0]).length;
      strIndex = m.index + m[0].length;
    }
  }
  passThrough(stage1.slice(strIndex));

  // Stage 3
  const unicodeOutput = pack.postProcess(s2Parts.join(''));
  return {
    unicodeOutput,
    charCount: n,
    unmatchedCount: unmatchedGlyphs.length,
    unmatchedGlyphs,
  };
}
