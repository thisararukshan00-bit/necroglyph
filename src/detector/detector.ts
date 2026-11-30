import type { DetectionResult, LanguagePack } from '../languagePacks/types';
import type { LanguagePackRegistry } from '../languagePacks/loader';

/**
 * Ordinary English punctuation that legacy fonts also use: weak evidence.
 * `%` is weak because it is ordinary English ("50%"). FM Abhaya text that uses
 * `%` is still detected through the signature bigrams (`Y%`, `%S`, `%s`, `S%`,
 * `s%`, `%a`).
 */
export const WEAK_ASCII: ReadonlySet<string> = new Set('.,;:!?*+/-%');

const STRONG_WEIGHT = 1.0;
const WEAK_WEIGHT = 0.5;
const BIGRAM_WEIGHT = 1.0;
const ENGLISH_PENALTY = 1.0;
/** Saturation steepness: score = 1 - exp(-K * density). */
const K = 4;
const FONT_HINT_BONUS = 0.3;
const LOW_CONFIDENCE_THRESHOLD = 0.1;
const MAX_RESULTS = 10;

const ENGLISH_BIGRAMS = new Set(
  (
    'th he in er an re on at en nd ti es or te of ed is it al ar st to nt ng se ha as ou io le ve co ' +
    'me de hi ri ro ic ne ea ra ce li ch ll be ma si om ur'
  ).split(' '),
);

interface PackFeatures {
  strong: Set<number>;
  weak: Set<number>;
  bigrams: Set<string>;
  hint: string;
}

const featureCache = new WeakMap<LanguagePack, PackFeatures>();

function featuresOf(pack: LanguagePack): PackFeatures {
  const cached = featureCache.get(pack);
  if (cached) return cached;
  const all = new Set<number>(pack.signature.distinctiveChars);
  const { singles, combos, rules } = pack.mappings;
  for (const list of [singles, combos, rules]) {
    for (const r of list) {
      for (const ch of Array.from(r.legacy)) {
        const cp = ch.codePointAt(0)!;
        if (cp > 0x7f) all.add(cp);
      }
    }
  }
  const strong = new Set<number>();
  const weak = new Set<number>();
  for (const cp of all) {
    if (cp <= 0x7f && WEAK_ASCII.has(String.fromCodePoint(cp))) weak.add(cp);
    else strong.add(cp);
  }
  const f: PackFeatures = {
    strong,
    weak,
    bigrams: new Set(pack.signature.distinctiveBigrams),
    hint: pack.encodingName.trim().toLowerCase(),
  };
  featureCache.set(pack, f);
  return f;
}

function isAsciiLetter(cp: number): boolean {
  return (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a);
}

/**
 * Score in [0,1] for how likely `input` is encoded with `pack`.
 *
 * Corroboration rule: WEAK chars (ordinary punctuation, and `%`) count with
 * weight 0.5 only when the input also has at least one STRONG distinctive char
 * hit or at least one signature-bigram hit. Otherwise they contribute 0, so
 * plain English punctuation can never produce a detection on its own. Each
 * position is counted at most once (strong, else weak, else bigram).
 *
 * Monotonicity (Req 3.6): density = (hits + bigramPositions - englishPenalty) / n.
 * Appending a STRONG distinctive char can only turn corroboration on, never
 * off, so weak hits that were counted stay counted and previously ignored ones
 * may now add (this extra contribution only helps). The numerator grows by
 * >= 1 while n grows by 1, so numerator/n does not decrease while the
 * numerator <= n (each position counts at most once). The appended char is
 * not an ASCII letter, so it adds no English bigram, and the penalty term is
 * normalised by a larger n, so it does not grow. The saturating transform is
 * monotone, hence score does not drop.
 * Precondition: STRONG chars only. WEAK chars are context-dependent and
 * outside this guarantee. FM Abhaya `%` text is still detected via the
 * signature bigrams (`Y%`, `%S`, `%s`, `S%`, `s%`, `%a`). */
export function scorePack(input: string, pack: LanguagePack, fontHint?: string): number {
  const cps = Array.from(input, (c) => c.codePointAt(0)!);
  const n = cps.length;
  if (n === 0) return 0;
  const f = featuresOf(pack);

  const counted = new Uint8Array(n);
  let hits = 0;
  let strongHitCount = 0;
  for (let i = 0; i < n; i++) {
    if (f.strong.has(cps[i])) {
      hits += STRONG_WEIGHT;
      strongHitCount++;
      counted[i] = 1;
    }
  }
  const covered = new Uint8Array(n);
  let coveredCount = 0;
  if (f.bigrams.size > 0) {
    for (let i = 0; i + 1 < n; i++) {
      if (f.bigrams.has(String.fromCodePoint(cps[i], cps[i + 1]))) {
        covered[i] = 1;
        covered[i + 1] = 1;
      }
    }
    for (let i = 0; i < n; i++) if (covered[i]) coveredCount++;
  }
  const corroborated = strongHitCount > 0 || coveredCount > 0;
  if (corroborated) {
    for (let i = 0; i < n; i++) {
      if (!counted[i] && f.weak.has(cps[i])) {
        hits += WEAK_WEIGHT;
        counted[i] = 1;
      }
    }
  }
  let bigramPositions = 0;
  for (let i = 0; i < n; i++) if (covered[i] && !counted[i]) bigramPositions++;
  let english = 0;
  for (let i = 0; i + 1 < n; i++) {
    const a = cps[i];
    const b = cps[i + 1];
    if (isAsciiLetter(a) && isAsciiLetter(b)) {
      const pair = String.fromCharCode(a | 0x20, b | 0x20);
      if (ENGLISH_BIGRAMS.has(pair)) english++;
    }
  }

  let density = (hits + bigramPositions * BIGRAM_WEIGHT) / n - (english / n) * ENGLISH_PENALTY;
  if (!Number.isFinite(density) || density < 0) density = 0;
  let score = 1 - Math.exp(-K * density);
  if (!Number.isFinite(score)) score = 0;
  score = Math.min(1, Math.max(0, score));

  if (fontHint !== undefined && fontHint.trim().toLowerCase() === f.hint) {
    score = Math.min(1, score + FONT_HINT_BONUS);
  }
  return score;
}

export function detect(
  input: string,
  registry: LanguagePackRegistry,
  fontHint?: string,
): DetectionResult[] {
  if (input.length === 0) return [];
  const packs = registry.getAll();
  if (packs.length === 0) return [];

  const scored = packs.map((p) => ({
    encodingName: p.encodingName,
    displayName: p.displayName,
    confidenceScore: scorePack(input, p, fontHint),
  }));
  scored.sort((a, b) =>
    b.confidenceScore !== a.confidenceScore
      ? b.confidenceScore - a.confidenceScore
      : a.encodingName < b.encodingName
        ? -1
        : a.encodingName > b.encodingName
          ? 1
          : 0,
  );
  let kept = scored.filter((c) => c.confidenceScore > LOW_CONFIDENCE_THRESHOLD);
  if (kept.length === 0) kept = [scored[0]];
  return kept.slice(0, MAX_RESULTS).map((c) => ({
    ...c,
    lowConfidence: c.confidenceScore <= LOW_CONFIDENCE_THRESHOLD,
  }));
}
