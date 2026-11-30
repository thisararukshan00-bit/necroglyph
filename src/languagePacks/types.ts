// --- Core pack types ---

export interface RewriteRule {
  legacy: string;   // one or more legacy code points
  unicode: string;  // one or more Unicode code points
}

export interface PandukabhayaMappings {
  rules:   RewriteRule[];  // Stage 1: ordered substitutions
  singles: RewriteRule[];  // Stage 2: single-code-point mappings
  combos:  RewriteRule[];  // Stage 2: multi-code-point mappings (tried before singles)
}

export interface PackSignature {
  distinctiveChars:   number[];   // code points highly specific to this encoding
  distinctiveBigrams: string[];   // two-char sequences highly specific to this encoding
}

export interface UnicodeBlockRange {
  start: number;  // inclusive
  end:   number;  // inclusive
}

export type PostProcessor = (intermediate: string) => string;

export interface LanguagePackMetadata {
  encodingName:       string;              // 1–64 chars
  displayName:        string;              // 1–128 chars
  language:           string;
  script:             string;
  verificationStatus: 'verified' | 'beta';
  version:            string;              // "MAJOR.MINOR.PATCH" raw string from JSON
  sourceReference:    string;
}

export interface PackVersion {
  major: number;
  minor: number;
  patch: number;
}

export interface LanguagePack {
  encodingName:          string;
  displayName:           string;
  language:              string;
  script:                string;
  verificationStatus:    'verified' | 'beta';
  version:               PackVersion;
  sourceReference:       string;
  mappings:              PandukabhayaMappings;
  postProcess:           PostProcessor;
  signature:             PackSignature;
  expectedUnicodeBlocks: UnicodeBlockRange[];
}

// --- Detection ---

export interface DetectionResult {
  encodingName:    string;
  displayName:     string;
  confidenceScore: number;   // [0.0, 1.0]
  lowConfidence:   boolean;  // true if score <= 0.1
}

// --- Conversion ---

export interface UnmatchedGlyph {
  position:          number;  // 0-based position in input
  originalCodePoint: number;  // code point that matched no rule
}

export interface ConversionResult {
  unicodeOutput:   string;
  charCount:       number;
  unmatchedCount:  number;
  unmatchedGlyphs: UnmatchedGlyph[];
}

export interface ConversionReport {
  charCount:      number;
  unmatchedCount: number;
  unmatchedGlyphEntries: Array<{ positionOneBased: number; codePoint: string }>;
  fullSuccess:    boolean;  // unmatchedCount === 0
}

// --- Input Buffer ---

export interface WriteResult {
  accepted: string;   // the text actually stored (may be truncated)
  rejected: boolean;  // true if truncation occurred
}

// --- DOCX Extractor ---

export interface DocxExtractResult {
  text:      string;           // paragraph text only, LF-separated, whitespace preserved
  fontHint?: string;           // first recognised legacy font name from run properties
}

export type DocxExtractError =
  | { kind: 'malformed';   message: string }
  | { kind: 'empty' }
  | { kind: 'unsupported'; message: string };

// --- Pretty Printer ---

export type PrettyPrinterError =
  | { kind: 'lone-surrogate'; position: number }
  | { kind: 'too-long';       length: number };

// --- Result monad ---

export type Result<T, E> =
  | { ok: true;  value: T }
  | { ok: false; error: E };

// --- Version helpers ---

/**
 * Compare two PackVersions.
 * Returns positive if a > b, negative if a < b, 0 if equal.
 * Comparison order: major, then minor, then patch.
 */
export function compareVersions(a: PackVersion, b: PackVersion): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}
