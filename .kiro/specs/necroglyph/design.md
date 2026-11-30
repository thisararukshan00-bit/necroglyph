# Design Document

## Overview

Necroglyph is a static TypeScript/Vite web application that converts text trapped in legacy pre-Unicode font encodings into proper Unicode. Users paste text directly or upload `.txt` / `.docx` files; the Detector suggests the most likely encoding; the Converter applies the chosen Language Pack's ordered Rewrite_Rules and Post_Processor; and the result is displayed with copy and download options. A stretch-goal Séance Mode delegates unknown-encoding decipherment to an AI API called from a thin serverless function so the API key never reaches the browser.

The design is driven by eleven requirements with correctness properties verified by property-based tests using Vitest and fast-check. The project lives at the workspace root so `.kiro/` is at the repo root.

---

## Architecture

### System Diagram

```mermaid
flowchart TD
    subgraph Browser["Browser (Static SPA)"]
        UI["UI Layer\n(React + Vite)"]
        IB["Input Buffer Manager\n(CP1252 decode)"]
        DX["DOCX Extractor\n(mammoth.js + font-hint)"]
        DET["Detector\n(char freq + bigram + font hint)"]
        CONV["Converter\n(rewrite rules + post-processor)"]
        PP["Pretty Printer"]
        LPL["Language Pack Loader"]
    end

    subgraph LangPacks["language-packs/ (bundled assets)"]
        LP1["fm-abhaya/"]
        LP2["dl-manel/"]
        LP3["... (future packs)"]
    end

    subgraph ServerFn["Serverless Function (api/seance.ts)"]
        SF["Séance Handler"]
        AI["AI Provider\n(env var key)"]
    end

    subgraph Deploy["Deployment (Vercel / Netlify)"]
        CDN["CDN — static assets"]
        FN["Function runtime"]
    end

    User -->|paste / type| UI
    User -->|upload file| UI
    UI --> IB
    UI -->|.docx| DX --> IB
    DX -->|font-name hint| DET
    IB -->|detect trigger| DET
    DET -->|reads pack signatures| LPL
    LPL -->|loads JSON| LangPacks
    DET -->|ranked candidates| UI
    UI -->|convert trigger| CONV
    CONV -->|reads rules| LPL
    CONV -->|unicode string| PP
    PP -->|UTF-8 bytes| UI
    UI -->|POST /api/seance| SF
    SF --> AI
    SF -->|result| UI
    CDN --> Browser
    FN --> ServerFn
```

### Deployment Topology

- The project lives at the **workspace root** (not in a nested `necroglyph/` subfolder) so `.kiro/` is at the repo root and committed to version control.
- The browser bundle (`dist/`) is served from a CDN edge (Vercel static / Netlify CDN).
- Language pack JSON files are bundled at build time via Vite's `import.meta.glob` — no runtime network fetch needed.
- A single serverless function (`api/seance.ts`) runs in a Node.js 20 runtime and reads `SEANCE_API_KEY` from environment variables. It is invoked only when the user activates Séance Mode.
- No database, no session storage, no user accounts.

---

## Components and Interfaces

### 1. Language Pack Loader (`src/languagePacks/loader.ts`)

Responsible for scanning and hydrating all Language Packs at application startup.

```typescript
interface LanguagePackLoader {
  /** Called once at startup; populates the registry */
  loadAll(): Promise<LanguagePackRegistry>;
}

interface LanguagePackRegistry {
  getAll(): LanguagePack[];
  getByName(encodingName: string): LanguagePack | undefined;
}
```

Implementation strategy: `import.meta.glob('/language-packs/*/rules.json', { eager: true })` and `import.meta.glob('/language-packs/*/metadata.json', { eager: true })` at build time. At runtime, the loader iterates the glob results, validates each pair, and constructs `LanguagePack` objects. Packs with missing files, invalid metadata, duplicate names (keeping highest version), or unrecognised status values are skipped with console warnings (Req 4.1, 4.10, 4.11).

### 2. Detector (`src/detector/detector.ts`)

Scores the Input Buffer against each Language Pack's signature and returns a ranked list.

```typescript
interface Detector {
  detect(input: string, registry: LanguagePackRegistry, fontHint?: string): DetectionResult[];
}
```

**Algorithm** (distinctive-character + bigram scoring):

1. **ASCII scoring** (not a gate): if all code points are in 0x20–0x7E, do **not** reject or return 0.0. Instead, apply the scoring below with the ASCII-aware feature set. Real FM Abhaya text (e.g. `"Y%S ,xld"`, `"fmd"`) is pure ASCII. Setting every pack to 0.0 for ASCII-only input would make detection useless for the primary use case.
2. Build `charFreq: Map<number, number>` and `bigramFreq: Map<string, number>` from input.
3. For each Language Pack:
   a. `charScore = Σ charFreq[cp] / totalCodePoints` for `cp` in pack's distinctive-character set (e.g. for FM Abhaya: `%`, `,`, `;`, `>`, `<`, `=` when appearing in word-context positions).
   b. `bigramScore = Σ bigramFreq[bg] / totalBigrams` for `bg` in pack's distinctive-bigram set, minus a penalty proportional to the frequency of common English letter bigrams (`th`, `he`, `in`, `er`, `an`) to distinguish legacy Sinhala from plain English text.
   c. `rawScore = 0.6 * charScore + 0.4 * bigramScore`, clipped to `[0.0, 1.0]`.
   d. If `fontHint` matches this pack's `encodingName`, add 0.3 bonus capped at 1.0 (Req 3.10).
4. Sort descending by score; break ties alphabetically by `encodingName` (Req 3.2).
5. Return at most 10 candidates (Req 3.1). If all scores ≤ 0.1, return the single highest with `lowConfidence: true` (Req 3.3, 3.5) — but do **not** set `notLegacyText: true` unless the input is confirmed non-legacy by a separate heuristic (e.g. all-whitespace, zero-length).
6. The detect function is pure with no side effects (Req 3.7).

Signature data (distinctive chars and bigrams per pack) is stored in each pack's `signature.json` file, compiled from the pack's Rewrite_Rules by a build-time script.

### 3. Converter (`src/converter/converter.ts`)

Applies a Language Pack's ordered Rewrite_Rules using longest-match greedy scanning, then runs the Post_Processor.

```typescript
interface Converter {
  convert(input: string, pack: LanguagePack): ConversionResult;
}
```

**Algorithm** (two-stage, Pandukabhaya-compatible):

**Stage 1 — Ordered rules substitution:**
1. Scan the input string left-to-right. At each position, test each entry in `mappings.rules` in declaration order.
2. If `rule.legacy` matches the substring at the cursor, emit `rule.unicode` and advance the cursor by `rule.legacy.length`. Continue to Stage 1 at the new position.
3. If no rule matches at the current position, leave the character for Stage 2 and advance by 1.

**Stage 2 — Longest-match regex over combos then singles:**
4. Build a compiled regex alternation from `mappings.combos` entries first, then `mappings.singles` entries, each sorted by pattern length descending (longest first) so the regex engine picks the longest match at each position.
5. Apply the regex globally to the Stage-1 output, replacing each match with its Unicode counterpart.
6. Characters that match no combo or single pass through unchanged (pass-through). Record each unmatched non-ASCII, non-whitespace, non-punctuation code point and its zero-based position in `unmatchedGlyphs` (Req 4.7).

**Stage 3 — Post-Processor:**
7. Pass the Stage-2 output through `pack.postProcess(output)` for Sinhala-specific reordering and conjunct resolution (Req 4.6).

The Converter is a pure function (Req 4.9).

### 4. Post-Processor (`src/converter/postProcessor.ts`)

A per-pack pure function that transforms the intermediate Unicode string produced by the rule engine into properly ordered canonical Unicode. For Sinhala packs this handles:

- **Pre-base vowel reordering**: moves pre-base vowel signs (e.g., ඊ-related dependent vowels) to their canonical position before the consonant they modify.
- **Conjunct/ligature resolution**: replaces sequences that mammoth or legacy fonts represent as single glyphs with the correct Unicode consonant + virama + consonant sequences.

```typescript
type PostProcessor = (intermediate: string) => string;
```

Each Language Pack declares its `postProcess` function in its pack module (`language-packs/<name>/postProcess.ts`); a no-op default is used when none is provided.

### 5. Pretty Printer (`src/prettyPrinter/prettyPrinter.ts`)

Serialises a Unicode string to a UTF-8 byte sequence.

```typescript
interface PrettyPrinter {
  serialise(unicode: string): Result<Uint8Array, PrettyPrinterError>;
}
```

- Validates: rejects any string containing lone surrogates U+D800–U+DFFF (Req 9.5).
- Validates: rejects strings longer than 10 000 000 code points (Req 9.4).
- Uses `new TextEncoder().encode(unicode)` for UTF-8 encoding.
- Returns a `Result` discriminated union.

### 6. DOCX Extractor (`src/docxExtractor/extractor.ts`)

Wraps mammoth.js to extract paragraph text and font-name hints from `.docx` buffers.

```typescript
interface DocxExtractor {
  extract(buffer: ArrayBuffer): Promise<Result<DocxExtractResult, DocxExtractError>>;
}

interface DocxExtractResult {
  text: string;          // paragraph text only, LF-separated, whitespace preserved
  fontHint?: string;     // first recognised legacy font name found in run properties, if any
}
```

- Calls `mammoth.extractRawText({ arrayBuffer: buffer })` for body paragraph text (Req 9.1).
- Preserves paragraph breaks as single `\n`; does **not** collapse or normalise whitespace within paragraphs (Req 9.2). This reconciles the earlier contradiction: whitespace collapsing is removed from the extractor entirely — the Input_Buffer Manager and Converter preserve whitespace faithfully.
- Additionally parses run-level `<w:rFonts>` attributes via a custom mammoth style map or direct XML inspection of `word/document.xml` to extract `fontHint` (Req 2.4).
- Returns an error if mammoth throws (malformed / password-protected file, Req 9.3).
- Returns an error if the extracted string is empty (Req 2.8).

### 7. CP1252 Decoder (`src/inputBuffer/cp1252.ts`)

Converts raw byte arrays from `.txt` file reads, or the JS character codes produced when the browser pastes CP1252-encoded text from the clipboard, into the Input_Buffer string.

```typescript
function decodeCP1252(bytes: Uint8Array | number[]): string;
```

- Maps each byte 0x00–0x7F to the identical Unicode code point.
- Maps bytes 0x80–0x9F using the CP1252 special-character table (e.g., 0x80 → U+20AC €, 0x9F → U+0178 Ÿ).
- Maps bytes 0xA0–0xFF to U+00A0–U+00FF (Latin-1 supplement), which for legacy Sinhala fonts correspond to the glyph codes the Rewrite_Rules operate on.
- This decoder is used both by the `.txt` file upload path (Req 2.2) and by the paste handler (Req 1.5).

### 8. Input Buffer Manager (`src/inputBuffer/inputBufferManager.ts`)

Mediates all writes to the Input Buffer, enforcing the 500 000-character limit and recording any font hint.

```typescript
interface InputBufferManager {
  write(text: string, fontHint?: string): WriteResult;
  clear(): void;
  read(): string;
  getFontHint(): string | undefined;
  charCount(): number;
}
```

- `write`: truncates if `charCount() + text.length > 500_000` and sets `rejected: true` (Req 1.3).
- Does not normalise or collapse whitespace (Req 1.4).
- Stores `fontHint` supplied by the DOCX extractor for use by the Detector (Req 2.4, 3.10).
- Emits a debounced change notification within 100 ms (Req 1.2).

### 9. Séance Mode Server Function (`api/seance.ts`)

A thin Node.js serverless function deployed alongside the static site.

```typescript
// POST /api/seance
// Request body: { input: string; detectedEncoding: string | null; bomPresent: boolean }
// Response body: { mapping: string; confidencePct: number } | { error: string }
```

- Reads `process.env.SEANCE_API_KEY` — never hardcoded (Req 6.1).
- Validates request: `input.length ≤ 50_000` (Req 6.2).
- Transmits only `input`, `detectedEncoding`, and `bomPresent` to the AI provider (Req 6.6).
- Returns error + HTTP 502 on AI failure; client retries up to 3 times (Req 6.5, 6.7).
- Times out after 30 s (Req 6.5).

### 10. UI Layer (`src/ui/`)

Built with React 18 + TypeScript. Organised into page-level components that wire the pure-logic modules together.

Key sub-components:

| Component | Responsibility |
|---|---|
| `TextInputArea` | Textarea bound to InputBufferManager; ARIA-labelled (Req 8.1) |
| `FileUploadZone` | Drag-drop + file picker; triggers DOCX extractor or CP1252 decode (Req 2.1) |
| `EncodingSelector` | Renders DetectionResult list; user picks encoding; provides manual override control to select any pack directly (Req 3.11, 4.4, 4.5) |
| `ConversionOutput` | Read-only scrollable output; copy/download buttons (Req 5) |
| `ConversionReport` | Collapsible list of unmatched glyphs (Req 5.8) |
| `SeanceModePanel` | Triggered when low-confidence detection occurs (Req 6) |
| `HauntedHeader` | App title, subtitle, Halloween theme (Req 7.6) |
| `AriaLiveRegion` | Polite/assertive announcements (Req 8.3) |

Theming is applied via CSS custom properties in `src/styles/theme.css`. All strings live in `src/i18n/en.ts` (Req 8.5).

Animation: the character-reveal effect calculates `stepMs = Math.max(20, Math.floor(3000 / outputLength))` so total duration never exceeds 3 seconds (Req 7.3). Under `prefers-reduced-motion` the animation is skipped entirely (Req 7.8).

Sound: the typewriter click is synthesised entirely via the Web Audio API — a short exponential-decay oscillator burst. No audio file assets are included (Req 7.4).

---

## Data Models

### `LanguagePack`

```typescript
interface LanguagePack {
  encodingName: string;              // 1–64 chars
  displayName: string;               // 1–128 chars
  language: string;
  script: string;
  verificationStatus: 'verified' | 'beta';
  version: { major: number; minor: number; patch: number };
  sourceReference: string;           // URL or bibliographic citation
  rules: RewriteRule[];              // ordered, 1–4096 entries
  postProcess: PostProcessor;        // identity function if not provided
  signature: PackSignature;          // distinctive chars + bigrams for detection
  expectedUnicodeBlocks: UnicodeBlockRange[]; // for output-block containment property
}

/** Pandukabhaya-compatible pack structure */
interface PandukabhayaMappings {
  rules:  RewriteRule[];   // ordered substitutions applied in Stage 1
  singles: RewriteRule[];  // single-code-point mappings used in Stage 2
  combos:  RewriteRule[];  // multi-code-point mappings used in Stage 2 (tried before singles)
}

interface RewriteRule {
  legacy: string;          // one or more legacy code points (legacy font glyph sequence)
  unicode: string;         // one or more Unicode code points (correct Unicode output)
}

interface PackSignature {
  distinctiveChars: number[];        // code points highly specific to this encoding
  distinctiveBigrams: string[];      // two-char sequences highly specific to this encoding
}

interface UnicodeBlockRange {
  start: number;   // inclusive
  end: number;     // inclusive
}
```

### `fm_abhaya.json` / `rules.json` Schema

FM Abhaya uses the Pandukabhaya layout stored in `language-packs/fm-abhaya/fm_abhaya.json` (source: MIT-licensed `akuruAI/Pandukabhaya`):

```json
{
  "mappings": {
    "rules":   [ { "legacy": "...", "unicode": "..." } ],
    "singles": [ { "legacy": "...", "unicode": "..." } ],
    "combos":  [ { "legacy": "...", "unicode": "..." } ]
  }
}
```

The loader reads `mappings.rules`, `mappings.singles`, and `mappings.combos`. Future packs that do not use the Pandukabhaya layout may use a flat `rules.json` with a top-level `rules` array instead. The mapping data MUST come from a documented, licence-compatible source cited in `metadata.json`'s `sourceReference` field.

### `metadata.json` Schema

```json
{
  "$schema": "https://necroglyph.example/schemas/metadata.json",
  "encodingName": "FM Abhaya",
  "displayName": "FM Abhaya (Sinhala)",
  "language": "Sinhala",
  "script": "Sinhala",
  "verificationStatus": "beta",
  "version": "1.0.0",
  "sourceReference": "https://github.com/akuruAI/Pandukabhaya (MIT License)"
}
```

FM Abhaya ships as `beta` initially; its `verificationStatus` is changed to `verified` only after all Golden_Test_Pairs pass (Req 4.8, 4.12). DL-Manel ships as `beta`.

### `golden-tests.json` Schema

Stored in `language-packs/<name>/golden-tests.json`:

```json
{
  "pairs": [
    { "legacy": "...", "unicode": "..." },
    { "legacy": "...", "unicode": "..." }
  ]
}
```

Each pair specifies a legacy input string and its certified correct Unicode output (Req 4.12). At least five pairs are required; pairs collectively cover at least three distinct Unicode code-point ranges within the expected output block.

### `DetectionResult`

```typescript
interface DetectionResult {
  encodingName: string;
  displayName: string;
  confidenceScore: number;     // [0.0, 1.0]
  lowConfidence: boolean;      // true if score <= 0.1
}
```

### `ConversionResult`

```typescript
interface ConversionResult {
  unicodeOutput: string;
  charCount: number;
  unmatchedCount: number;
  unmatchedGlyphs: UnmatchedGlyph[];
}

interface UnmatchedGlyph {
  /** 0-based position in input */
  position: number;
  /** Original code point that matched no rule */
  originalCodePoint: number;
}
```

### `ConversionReport`

```typescript
interface ConversionReport {
  charCount: number;
  unmatchedCount: number;
  /** 1-based positions for display */
  unmatchedGlyphEntries: Array<{ positionOneBased: number; codePoint: string }>;
  fullSuccess: boolean;    // unmatchedCount === 0
}
```

### `Result<T, E>` Discriminated Union

```typescript
type Result<T, E> =
  | { ok: true;  value: T }
  | { ok: false; error: E };
```

---

## Error Handling

| Scenario | Handler | User-visible message |
|---|---|---|
| Input > 500 000 chars | InputBufferManager | Error adjacent to textarea; no data lost (Req 1.3) |
| Unsupported file type | FileUploadZone | Error identifying the extension; Input Buffer unchanged (Req 2.5) |
| File > 10 MB | FileUploadZone | Error indicating size limit (Req 2.6) |
| Empty `.docx` | DocxExtractor | Error: document is empty (Req 2.8) |
| Malformed `.docx` | DocxExtractor | Error: file could not be parsed (Req 9.3) |
| No encoding match / ASCII-only | Detector | "Not legacy text — encoding could not be identified" + Séance Mode prompt (Req 3.3, 3.8) |
| Invalid pack metadata status | LanguagePackLoader | Pack skipped; console error (Req 4.10) |
| Duplicate pack name | LanguagePackLoader | Lower-version pack skipped; console warning (Req 4.11) |
| Unmatched glyph during conversion | Converter | Pass-through; recorded in report (Req 4.7) |
| Clipboard unavailable | CopyButton | Error: copy failed, manual copy prompt (Req 5.9) |
| Pretty Printer lone surrogate | PrettyPrinter | Returns `Result` error; UI shows conversion error |
| Séance Mode input > 50 000 chars | UI + server function | Error: input size limit for Séance Mode (Req 6.2) |
| Séance Mode AI error / timeout | SeanceModePanel | Error + retry control; disables after 3 retries (Req 6.5, 6.7) |
| No encoding selected at convert time | Pipeline | Abort with error: no encoding selected (Req 9.8) |

All errors surfaced to the user also post a message to the `assertive` ARIA live region (Req 8.3).

---

## Testing Strategy

### Unit Tests

Vitest example-based tests cover:

- `LanguagePackLoader`: loading valid packs, skipping packs with missing files, deduplication by version, invalid status rejection.
- `Detector`: ASCII-only input returns 0.0 for all packs; correct ranking; alphabetical tie-breaking; `lowConfidence` flag; font-hint bonus applied correctly.
- `Converter`: known FM Abhaya rule application, longest-match preference, pass-through of unmatched chars, Post_Processor called after rules.
- `PostProcessor` (Sinhala): pre-base vowel reordering, conjunct resolution.
- `CP1252Decoder`: 0x80–0x9F special chars, 0xA0–0xFF Latin-1 supplement, 0x00–0x7F ASCII pass-through.
- `PrettyPrinter`: empty string, lone surrogate rejection, max-length boundary.
- `DocxExtractor`: paragraph break → `\n`, whitespace preserved (not collapsed), font-hint extraction, empty doc error, malformed file error.
- `InputBufferManager`: 500 000-char limit, font-hint storage, no whitespace normalisation.
- UI components: snapshot tests for theming, ARIA label presence, keyboard navigation order.

### Property-Based Tests (fast-check, Vitest, numRuns: 1000)

| # | Property | Validates |
|---|---|---|
| 1 | **Pretty Printer UTF-8 round-trip**: for any `fc.fullUnicodeString()` with no lone surrogates, `decode(serialise(s)) === s` | Req 5.6, 9.6 |
| 2 | **Detector determinism**: same input + registry always returns deeply-equal results | Req 3.7 |
| 3 | **Detector confidence monotonicity**: adding distinctive chars to buffer B ≥ score of A | Req 3.6 |
| 4 | **Detection result bounds**: result length ∈ [1,10], all scores finite ∈ [0.0,1.0] | Req 3.1, 3.5 |
| 5 | **ASCII input scores zero**: any `fc.string({unit:'ascii'})` drawn from 0x20–0x7E gets 0.0 on all packs | Req 3.8 |
| 6 | **Converter output-block containment**: for any rule-set and any synthetic input composed from that rule-set's legacy patterns, all output code points are in `expectedUnicodeBlocks` ∪ ASCII ∪ Unicode whitespace/punctuation | Req 9.7 |
| 7 | **Converter determinism**: same input + pack always returns identical `unicodeOutput` | Req 4.9 |
| 8 | **Converter idempotency**: converting an already-converted string (whose code points are all in the Unicode output block, not the legacy domain) changes nothing — the output equals the input | Req 4.9 |
| 9 | **Unmatched glyph accounting**: for any input with at least one char not matching any rule, `unmatchedGlyphs.length` equals the count of pass-through positions recorded | Req 4.7 |
| 10 | **Golden_Test_Pairs pass**: for each Language_Pack, all declared Golden_Test_Pairs produce the certified Unicode output | Req 4.12 |

Properties 1–9 use synthetic arbitraries; Property 10 is data-driven from actual pack files.

---

## File and Folder Structure

The project lives at the workspace root (no nested `necroglyph/` folder):

```
.                                   ← workspace root (also repo root)
├── .kiro/
│   ├── hooks/
│   │   └── verify-on-pack-save.json   # PostFileSave hook (Req 11.1)
│   ├── settings/
│   │   └── mcp.json                   # MCP server configuration (Req 11.3)
│   ├── specs/
│   │   └── necroglyph/
│   │       ├── requirements.md
│   │       ├── design.md
│   │       └── tasks.md
│   └── steering/
│       ├── product.md
│       ├── tech.md
│       └── language-pack-format.md    # fileMatch: language-packs/** (Req 11.2)
├── api/
│   └── seance.ts                      # Serverless function (Séance Mode)
├── language-packs/
│   ├── fm-abhaya/
│   │   ├── rules.json
│   │   ├── metadata.json
│   │   ├── signature.json
│   │   ├── golden-tests.json
│   │   ├── postProcess.ts
│   │   └── tests/
│   │       └── fm-abhaya.test.ts
│   └── dl-manel/               # placeholder — deferred (no licence-compatible source yet)
│       ├── metadata.json       # verificationStatus: "beta", sourceReference: "TBD"
│       └── tests/
│           └── dl-manel.test.ts  # skipped until mapping source identified
├── src/
│   ├── converter/
│   │   ├── converter.ts
│   │   ├── converter.test.ts
│   │   └── postProcessor.ts
│   ├── detector/
│   │   ├── detector.ts
│   │   └── detector.test.ts
│   ├── docxExtractor/
│   │   ├── extractor.ts
│   │   └── extractor.test.ts
│   ├── i18n/
│   │   └── en.ts
│   ├── inputBuffer/
│   │   ├── cp1252.ts
│   │   ├── cp1252.test.ts
│   │   ├── inputBufferManager.ts
│   │   └── inputBufferManager.test.ts
│   ├── languagePacks/
│   │   ├── loader.ts
│   │   ├── loader.test.ts
│   │   ├── testUtils.ts
│   │   └── types.ts
│   ├── prettyPrinter/
│   │   ├── prettyPrinter.ts
│   │   └── prettyPrinter.test.ts
│   ├── styles/
│   │   └── theme.css
│   ├── ui/
│   │   ├── App.tsx
│   │   ├── components/
│   │   │   ├── AriaLiveRegion.tsx
│   │   │   ├── ConversionOutput.tsx
│   │   │   ├── ConversionReport.tsx
│   │   │   ├── EncodingSelector.tsx
│   │   │   ├── FileUploadZone.tsx
│   │   │   ├── HauntedHeader.tsx
│   │   │   ├── SeanceModePanel.tsx
│   │   │   └── TextInputArea.tsx
│   │   └── hooks/
│   │       ├── useConversion.ts
│   │       ├── useDetection.ts
│   │       └── useFileUpload.ts
│   └── main.tsx
├── tests/
│   └── converter.property.test.ts   # Properties 6–9 (output-block, determinism, idempotency, accounting)
├── scripts/
│   └── verify.ts
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
└── LICENSE                           # MIT
```

---

## Séance Mode Server Function Design

### Pattern

```typescript
// api/seance.ts
import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const { input, detectedEncoding, bomPresent } = req.body;
  if (typeof input !== 'string' || input.length > 50_000)
    return res.status(400).json({ error: 'Input exceeds 50 000 character limit' });
  const apiKey = process.env.SEANCE_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'Séance Mode is not configured' });
  // AI call with 30s AbortController timeout …
}
```

Key decisions: no key in client bundle, Zod validation of request body, `Promise.race` 30s timeout, retry counter in client state (max 3), experimental disclaimer always shown before output.

---

## Kiro Developer Tooling

### Hook: verify-on-pack-save

`.kiro/hooks/verify-on-pack-save.json`:

```json
{
  "version": "v1",
  "hooks": [{
    "name": "Verify language pack on save",
    "trigger": "PostFileSave",
    "matcher": "language-packs/",
    "action": { "type": "command", "command": "npm run verify" }
  }]
}
```

Runs `npm run verify` whenever any file inside `language-packs/` is saved, giving the developer immediate pass/fail feedback (Req 11.1).

### Steering: language-pack-format.md

`.kiro/steering/language-pack-format.md` front-matter:

```yaml
---
inclusion: fileMatch
fileMatchPattern: 'language-packs/**'
---
```

Body documents: required folder structure, `rules.json` schema, `metadata.json` schema (including `sourceReference`), `golden-tests.json` format, `signature.json` format, `postProcess.ts` contract, verification criteria (all Golden_Test_Pairs must pass before `verified` status), and the `npm run verify` command (Req 11.2).

### MCP Configuration

`.kiro/settings/mcp.json` configures `mcp-server-fetch` so Kiro can retrieve live reference documentation during development:

```json
{
  "mcpServers": {
    "fetch": {
      "command": "uvx",
      "args": ["mcp-server-fetch@latest"],
      "disabled": false
    }
  }
}
```

**How it is used concretely:**

- When writing or reviewing FM Abhaya rewrite rules, Kiro fetches the Sinhala Unicode block chart at `https://www.unicode.org/charts/PDF/U0D80.pdf` to verify that output code points (U+0D80–U+0DFF) are correct.
- When adding bigram signature data, Kiro fetches CLDR Sinhala exemplar characters at `https://raw.githubusercontent.com/unicode-org/cldr/main/common/main/si.xml` to identify which Sinhala characters are most distinctive.
- When auditing the Pandukabhaya mapping, Kiro fetches `https://raw.githubusercontent.com/akuruAI/Pandukabhaya/main/README.md` to confirm the MIT licence and attribution requirements.

No API keys are stored in this file (Req 11.3).

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement that bridges human-readable specification and machine-verifiable correctness.*

### Property 1: Pretty Printer UTF-8 round-trip

*For any* Unicode string with no lone surrogates and length ≤ 10 000 000, `TextDecoder('utf-8').decode(serialise(s).value)` SHALL equal `s`.

**Validates: Requirements 5.6, 9.6**

### Property 2: Detector determinism

*For any* non-empty Input Buffer and non-empty registry, invoking Detector any number of times with the same arguments SHALL always return a deeply-equal result.

**Validates: Requirements 3.7**: Detector confidence monotonicity

*For any* pack P and buffer A, adding at least one character from P's distinctive-character set to form buffer B SHALL produce `score(B, P) ≥ score(A, P)`.

**Validates: Requirements 3.6**

### Property 4: Detection result bounds

*For any* non-empty Input Buffer and non-empty registry, result length is in [1, 10] and all scores are finite numbers in [0.0, 1.0].

**Validates: Requirements 3.1, 3.5**

### Property 5: Detector ASCII-legacy discrimination

*For any* string composed entirely of the legacy-distinctive ASCII patterns of a given Language_Pack (e.g. FM Abhaya bigrams such as `Y%`, `%S`, `,x`) the Detector SHALL assign a Confidence_Score above 0.1 to that pack. *For any* string composed entirely of common English prose bigrams (`th`, `he`, `in`, `er`, `an`) with no legacy-distinctive patterns, the Detector SHALL assign a Confidence_Score ≤ 0.1 to all Sinhala Language_Packs.

**Validates: Requirements 3.8, 3.9**

### Property 6: Converter output-block containment

*For any* Language_Pack and any input string synthesised from that pack's legacy rule patterns, every code point in the Converter output SHALL be in `pack.expectedUnicodeBlocks` ∪ ASCII ∪ Unicode whitespace/punctuation.

**Validates: Requirements 9.7**

### Property 7: Converter determinism

*For any* input and pack, invoking Converter any number of times with the same arguments SHALL return an identical `unicodeOutput`.

**Validates: Requirements 4.9**

### Property 8: Converter idempotency

*For any* Unicode string whose code points are all within a pack's `expectedUnicodeBlocks` (i.e. already converted), running it through the Converter SHALL return the same string unchanged.

**Validates: Requirements 4.9**

### Property 9: Unmatched glyph accounting

*For any* input with at least one code point matching no rule, `unmatchedGlyphs.length` SHALL equal the count of pass-through positions in the output, and each entry's `position` SHALL index a pass-through character in the output at that zero-based offset.

**Validates: Requirements 4.7**

### Property 10: Golden_Test_Pairs correctness

*For each* installed Language_Pack, every declared Golden_Test_Pair SHALL produce the certified Unicode output when passed through the Converter (including its Post_Processor).

**Validates: Requirements 4.12**
