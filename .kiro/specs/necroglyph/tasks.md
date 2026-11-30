# Implementation Plan: Necroglyph

## Overview

Build a static TypeScript/Vite web application at the workspace root that converts legacy pre-Unicode font-encoded text to proper Unicode. Tasks proceed from scaffolding through pure-logic modules, then UI, then deployment config and Kiro tooling. Property-based tests (fast-check + Vitest, 1000 runs each) are required sub-tasks placed immediately after the code they validate. Séance Mode tasks are marked optional (stretch goal). Language pack data must come from a documented, licence-compatible source; golden test pairs must be developer-supplied and verified before a pack can be marked `verified`.

---

## Tasks

- [x] 1. Scaffold project at workspace root and initialise git
  - Run `git init` at the workspace root (not inside a nested folder)
  - Initialise a Vite + React + TypeScript project **at the workspace root**, using `index.html`, `src/`, `public/` etc. all at the root level
  - Install runtime dependencies: `react`, `react-dom`, `mammoth`
  - Install dev dependencies: `vitest`, `@vitest/coverage-v8`, `fast-check`, `@types/react`, `@types/react-dom`, `@vercel/node`
  - Create `vite.config.ts` with `import.meta.glob` support and `resolve.alias` for `src/`
  - Create `vitest.config.ts` with `environment: 'jsdom'`, `globals: true`, and coverage configuration
  - Create `tsconfig.json` with `strict: true`, `target: ES2022`, `lib: ["ES2022","DOM"]`
  - Add npm scripts: `dev`, `build`, `preview`, `test`, `verify`
  - Create the directory skeleton: `src/`, `api/`, `language-packs/`, `scripts/`, `tests/`
  - Create `LICENSE` with MIT license text
  - Verify `.kiro` is **not** listed in `.gitignore` (add an explicit comment in `.gitignore` that `.kiro` must remain tracked)
  - _Requirements: 4.1, 10.4, 11.4_

- [x] 2. Define shared types and utilities
  - [x] 2.1 Create `src/languagePacks/types.ts` with all shared interfaces and data models
    - Define `LanguagePack`, `LanguagePackMetadata`, `RewriteRule`, `PackSignature`, `UnicodeBlockRange`, `PostProcessor`, `DetectionResult`, `ConversionResult`, `UnmatchedGlyph`, `ConversionReport`, `WriteResult`, `DocxExtractResult`, `PrettyPrinterError`, `DocxExtractError`
    - Define `Result<T, E>` discriminated union type
    - Export `PackVersion` type and `compareVersions(a: PackVersion, b: PackVersion): number` helper
    - _Requirements: 4.2, 4.3, 4.7, 5.2_
  - [x] 2.2 Write unit tests for `compareVersions` in `src/languagePacks/types.test.ts`
    - Test equal versions, major/minor/patch precedence, and zero components
    - _Requirements: 4.11_

- [x] 3. Implement CP1252 Decoder
  - [x] 3.1 Create `src/inputBuffer/cp1252.ts` implementing `decodeCP1252(bytes: Uint8Array | number[]): string`
    - Map 0x00–0x7F → identical Unicode code point (ASCII pass-through)
    - Map 0x80–0x9F → CP1252 special-character table (e.g., 0x80 → U+20AC, 0x9F → U+0178)
    - Map 0xA0–0xFF → U+00A0–U+00FF (Latin-1 supplement; glyph codes for legacy Sinhala fonts)
    - _Requirements: 1.5, 2.2_
  - [x] 3.2 Write unit tests for `CP1252Decoder` in `src/inputBuffer/cp1252.test.ts`
    - Test: ASCII bytes pass through unchanged; 0x80 decodes to U+20AC; 0x9F decodes to U+0178; 0xA0 decodes to U+00A0; 0xFF decodes to U+00FF; full round-trip for a mixed byte array
    - _Requirements: 1.5, 2.2_

- [x] 4. Implement Language Pack Loader
  - [x] 4.1 Create `src/languagePacks/loader.ts` implementing `LanguagePackLoader` and `LanguagePackRegistry`
    - Use `import.meta.glob('/language-packs/*/rules.json', { eager: true })` and `import.meta.glob('/language-packs/*/metadata.json', { eager: true })` to import pack assets at build time
    - Skip packs with missing rules or metadata file; log console error (Req 4.1)
    - Validate metadata: `verificationStatus` must be `'verified'` or `'beta'`; skip and log error on invalid value (Req 4.10)
    - Validate `rules` list: between 1 and 4 096 entries (Req 4.2)
    - Resolve duplicate encoding names by keeping the highest version; log warning for skipped packs (Req 4.11)
    - Load `signature.json` for each pack (distinctive chars + bigrams); load `golden-tests.json`
    - Implement `LanguagePackRegistry.getAll()` and `getByName(encodingName)` (Req 4.1)
    - _Requirements: 4.1, 4.2, 4.3, 4.10, 4.11_
  - [x] 4.2 Write unit tests for `LanguagePackLoader` in `src/languagePacks/loader.test.ts`
    - Test: valid pack loaded correctly; pack with missing rules skipped; pack with missing metadata skipped; invalid `verificationStatus` causes skip; duplicate encoding name retains highest version; rules list outside 1–4096 causes skip
    - _Requirements: 4.1, 4.2, 4.10, 4.11_

- [x] 5. Create FM Abhaya Language Pack from Pandukabhaya source
  - [x] 5.1 Create `language-packs/fm-abhaya/metadata.json`
    - Set `encodingName: "FM Abhaya"`, `displayName: "FM Abhaya (Sinhala)"`, `language: "Sinhala"`, `script: "Sinhala"`, `verificationStatus: "beta"`, `version: "1.0.0"`
    - Set `sourceReference: "https://github.com/akuruAI/Pandukabhaya (MIT License)"`
    - _Requirements: 4.3, 4.8_
  - [x] 5.2 Copy `fm_abhaya.json` from the Pandukabhaya repository into `language-packs/fm-abhaya/fm_abhaya.json`
    - This file contains `mappings.rules`, `mappings.singles`, and `mappings.combos` — do NOT modify the mapping data
    - Verify the file is present and parseable; verify `mappings.rules`, `mappings.singles`, and `mappings.combos` are all arrays
    - _Requirements: 4.2, 4.8_
  - [x] 5.3 Copy the Pandukabhaya MIT `LICENSE` file into `language-packs/fm-abhaya/LICENSE`
    - Source: `https://github.com/akuruAI/Pandukabhaya/blob/main/LICENSE`
    - _Requirements: 4.8_
  - [x] 5.4 Create `language-packs/fm-abhaya/ATTRIBUTION.md`
    - Content: credit `akuruAI/Pandukabhaya` as the mapping data source with the GitHub URL and a statement that the data is used under the MIT License
    - _Requirements: 4.8_
  - [x] 5.5 Create `language-packs/fm-abhaya/signature.json`
    - Populate `distinctiveChars` with ASCII glyph codes that appear frequently in FM Abhaya text and rarely in plain English (e.g. `%`, `,`, `;`, `>`, `<`, `=` in word-context positions)
    - Populate `distinctiveBigrams` with two-character sequences compiled from the rules (e.g. `Y%`, `%S`, `,x`, `fmd`)
    - _Requirements: 3.9_
  - [x] 5.6 Create `language-packs/fm-abhaya/golden-tests.json` with at least five Golden_Test_Pairs
    - Each pair: a known FM Abhaya legacy input string and its certified correct Sinhala Unicode output
    - Pairs collectively cover at least three distinct Unicode code-point ranges in the Sinhala block (U+0D80–U+0DFF)
    - Derive pairs from verified real-world FM Abhaya samples, not invented data
    - _Requirements: 4.12_
  - [x] 5.7 Create `language-packs/fm-abhaya/postProcess.ts` implementing the Sinhala Post_Processor
    - Handle pre-base vowel reordering and conjunct/ligature resolution for FM Abhaya output
    - _Requirements: 4.6_
  - [x] 5.8 Create `language-packs/fm-abhaya/tests/fm-abhaya.test.ts`
    - Run all Golden_Test_Pairs through the Converter; assert each produces the certified Unicode output
    - Import and run the shared property test utility (output-block containment + determinism)
    - _Requirements: 4.12, 10.1, 10.2, 10.3_
  - [x] 5.9 Create DL-Manel placeholder pack (deferred — no licence-compatible source)
    - Create `language-packs/dl-manel/metadata.json` with `verificationStatus: "beta"`, `sourceReference: "TBD — licence-compatible source not yet identified"`
    - Create `language-packs/dl-manel/tests/dl-manel.test.ts` with a single skipped test documenting that the pack is deferred
    - Do NOT create `rules.json` or mapping data until a licence-compatible source is identified
    - _Requirements: 4.8_

- [x] 6. Implement Detector
  - [x] 6.1 Create `src/detector/detector.ts` implementing `Detector`
    - Do NOT gate or return 0.0 for ASCII-only input — FM Abhaya text is often pure ASCII (e.g. `"Y%S ,xld"`, `"fmd"`) (Req 3.8)
    - Build `charFreq` and `bigramFreq` maps from input
    - For each pack: compute `charScore` (60%) from distinctive ASCII glyph patterns + `bigramScore` (40%) with English-bigram penalty, clip to [0,1] (Req 3.9)
    - Apply +0.3 font-hint bonus capped at 1.0 for matching pack (Req 3.10)
    - Sort descending; break ties alphabetically (Req 3.2); return at most 10 (Req 3.1)
    - If all scores ≤ 0.1 set `lowConfidence: true` on the top result; do NOT set `notLegacyText` (Req 3.3, 3.5)
    - Implement as a pure function (Req 3.7)
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.7, 3.8, 3.9, 3.10_
  - [x] 6.2 Write unit tests for `Detector` in `src/detector/detector.test.ts`
    - Test: ASCII FM Abhaya sample (`"Y%S ,xld"`) scores > 0.1 for FM Abhaya pack; plain English prose scores ≤ 0.1 for all Sinhala packs; correct ranking order; alphabetical tie-breaking; `lowConfidence` flag; font-hint bonus applied; result count capped at 10
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.8, 3.10_
  - [x] 6.3 Write property test for Detector confidence monotonicity
    - **Property 3: Detector confidence monotonicity**
    - Generate buffer A and buffer B = A + at least one char from pack P's distinctive set; assert `score(B, P) >= score(A, P)`
    - Run with `numRuns: 1000`
    - **Validates: Requirements 3.6**
  - [x] 6.4 Write property test for Detector determinism
    - **Property 2: Detector determinism**
    - Invoke Detector multiple times with same input + registry; assert all results deeply equal
    - Run with `numRuns: 1000`
    - **Validates: Requirements 3.7**
  - [x] 6.5 Write property test for Detection result count bounds
    - **Property 4: Detection result count bounds**
    - For any non-empty input + non-empty registry, assert length ∈ [1,10] and all scores finite ∈ [0.0,1.0]
    - Run with `numRuns: 1000`
    - **Validates: Requirements 3.1, 3.5**
  - [x] 6.6 Write property test for ASCII-legacy discrimination
    - **Property 5: Detector ASCII-legacy discrimination**
    - Generate strings from FM Abhaya distinctive bigrams; assert FM Abhaya scores > 0.1
    - Generate strings from common English bigrams (th, he, in, er, an) with no legacy patterns; assert all Sinhala packs score ≤ 0.1
    - Run with `numRuns: 1000`
    - **Validates: Requirements 3.8, 3.9**

  - [x] 6.7 Add manual encoding-override control to `EncodingSelector`
    - Provide a UI control (e.g. dropdown) that lists all installed Language_Packs and allows the user to select one directly, bypassing the Detector's ranked list
    - The selected pack is passed directly to the Converter without re-running the Detector
    - ARIA label from `en.ts`; keyboard accessible (Req 8.1, 8.2)
    - _Requirements: 3.11, 8.1, 8.2_

- [x] 7. Implement Converter and Post-Processor
  - [x] 7.1 Create `src/converter/converter.ts` implementing `Converter`
    - **Stage 1 — Ordered rules**: scan left-to-right; for each position try `mappings.rules` in declaration order; on match emit `rule.unicode` and advance cursor by `rule.legacy.length`
    - **Stage 2 — Longest-match regex**: build a compiled regex alternation from `mappings.combos` (tried first) then `mappings.singles`, each sorted by pattern length descending; apply globally to Stage-1 output
    - Characters matching no rule in either stage pass through unchanged; record unmatched non-ASCII, non-whitespace, non-punctuation code points in `unmatchedGlyphs` with zero-based positions (Req 4.7)
    - **Stage 3 — Post-Processor**: call `pack.postProcess(output)` on Stage-2 result (Req 4.6)
    - Return `ConversionResult` with `unicodeOutput`, `charCount`, `unmatchedCount`, `unmatchedGlyphs`
    - Implement as a pure function (Req 4.9)
    - _Requirements: 4.6, 4.7, 4.9, 5.2_
  - [x] 7.2 Create `src/converter/postProcessor.ts` with default identity Post_Processor
    - Export `identityPostProcessor: PostProcessor` (returns input unchanged)
    - _Requirements: 4.6_
  - [x] 7.3 Write unit tests for `Converter` in `src/converter/converter.test.ts`
    - Test: a `rules` match is applied before singles/combos at the same position; a combo is preferred over a single when both match; unmatched non-ASCII char recorded in `unmatchedGlyphs`; ASCII chars pass through silently; empty input returns empty output; `unmatchedCount` equals `unmatchedGlyphs.length`; Post_Processor called on Stage-2 output; known FM Abhaya golden pair produces correct Sinhala Unicode
    - _Requirements: 4.6, 4.7, 4.9_
  - [x] 7.4 Write property test for Converter output-block containment
    - **Property 6: Converter output-block containment**
    - Generate synthetic input from a pack's legacy patterns; assert all output code points ∈ `expectedUnicodeBlocks` ∪ ASCII ∪ whitespace/punctuation
    - Run with `numRuns: 1000`
    - **Validates: Requirements 9.7**
  - [x] 7.5 Write property test for Converter determinism
    - **Property 7: Converter determinism**
    - Same input + pack always returns identical `unicodeOutput`
    - Run with `numRuns: 1000`
    - **Validates: Requirements 4.9**
  - [x] 7.6 Write property test for Converter idempotency
    - **Property 8: Converter idempotency**
    - Input whose code points are all in `expectedUnicodeBlocks` (already converted) passes through unchanged
    - Run with `numRuns: 1000`
    - **Validates: Requirements 4.9**
  - [x] 7.7 Write property test for unmatched glyph accounting
    - **Property 9: Unmatched glyph accounting**
    - Input with at least one out-of-domain non-ASCII char: `unmatchedGlyphs.length` equals count of pass-through positions recorded
    - Run with `numRuns: 1000`
    - **Validates: Requirements 4.7**

- [x] 8. Checkpoint — core logic
  - Ensure all tests pass for `types`, `cp1252`, `loader`, `detector`, and `converter` modules; ask the user if any questions arise.

- [x] 9. Implement Pretty Printer
  - [x] 9.1 Create `src/prettyPrinter/prettyPrinter.ts` implementing `PrettyPrinter`
    - Reject lone surrogates U+D800–U+DFFF; reject strings > 10 000 000 code points (Req 9.4, 9.5)
    - Use `new TextEncoder().encode(unicode)` for UTF-8 serialisation
    - Return `Result<Uint8Array, PrettyPrinterError>`
    - _Requirements: 5.5, 5.6, 9.4, 9.5, 9.6_
  - [x] 9.2 Write unit tests for `PrettyPrinter` in `src/prettyPrinter/prettyPrinter.test.ts`
    - Test: empty string → empty bytes; lone surrogate → error; string > 10M → error; ASCII → correct bytes; multi-byte Unicode → correct bytes
    - _Requirements: 9.4, 9.5_
  - [x] 9.3 Write property test for Pretty Printer UTF-8 round-trip
    - **Property 1: Pretty Printer UTF-8 round-trip**
    - `fc.fullUnicodeString()` (no lone surrogates); assert `TextDecoder.decode(serialise(s).value) === s`
    - Run with `numRuns: 1000`
    - **Validates: Requirements 5.6, 9.6**

- [x] 10. Implement DOCX Extractor
  - [x] 10.1 Create `src/docxExtractor/extractor.ts` implementing `DocxExtractor`
    - Call `mammoth.extractRawText({ arrayBuffer: buffer })` for body paragraph text (Req 9.1)
    - Preserve paragraph breaks as single `\n`; preserve all whitespace within paragraphs exactly as stored — do NOT collapse or normalise any whitespace (Req 9.2)
    - Parse `<w:rFonts>` attributes to extract `fontHint` (first recognised legacy font name) (Req 2.4)
    - Return error if mammoth throws (malformed / password-protected, Req 9.3)
    - Return error if extracted string is empty (Req 2.8)
    - _Requirements: 2.3, 2.4, 2.8, 9.1, 9.2, 9.3_
  - [x] 10.2 Write unit tests for `DocxExtractor` in `src/docxExtractor/extractor.test.ts`
    - Test: paragraph breaks become `\n`; whitespace within paragraph preserved (not collapsed); font name extracted as `fontHint`; no font hint when no recognised font present; empty document returns error; malformed buffer returns error
    - _Requirements: 2.4, 2.8, 9.1, 9.2, 9.3_

- [x] 11. Implement Input Buffer Manager
  - [x] 11.1 Create `src/inputBuffer/inputBufferManager.ts` implementing `InputBufferManager`
    - `write(text, fontHint?)`: truncate if `charCount() + text.length > 500_000`, set `rejected: true` (Req 1.3); store `fontHint` (Req 2.4)
    - `clear()`, `read()`, `getFontHint()`, `charCount()`
    - Emit debounced change notification within 100 ms (Req 1.2)
    - Do not normalise or collapse whitespace (Req 1.4)
    - _Requirements: 1.2, 1.3, 1.4, 2.4_
  - [x] 11.2 Write unit tests for `InputBufferManager` in `src/inputBuffer/inputBufferManager.test.ts`
    - Test: write below limit accepted; write exceeding limit truncated + `rejected: true`; `clear()` resets state; `getFontHint()` returns stored hint; no whitespace normalisation applied; emoji/multi-byte chars preserved exactly
    - _Requirements: 1.2, 1.3, 1.4, 2.4_

- [x] 12. Create Language Pack test harness and `verify` script
  - [x] 12.1 Create `src/languagePacks/testUtils.ts` — shared test utility
    - Export `runGoldenTests(pack: LanguagePack)` that reads the pack's `golden-tests.json` and asserts each pair produces the certified Unicode output via the Converter (including Post_Processor)
    - Export `runOutputBlockProperty(pack: LanguagePack, numRuns = 1000)` that runs Property 6 using fast-check
    - Export `runDeterminismProperty(pack: LanguagePack, numRuns = 1000)` that runs Property 7 using fast-check
    - _Requirements: 10.2, 10.3_
  - [x] 12.2 Create `scripts/verify.ts` — CLI entry point for `npm run verify`
    - Discover all `language-packs/*/tests/*.test.ts` files
    - Spawn Vitest in `--run` mode targeting discovered test files
    - Exit non-zero if any pack test fails or if a test file is absent/unparseable (Req 10.4, 10.5)
    - Write error to stderr identifying the affected pack by name (Req 10.5)
    - _Requirements: 4.13, 10.4, 10.5_

- [x] 13. Write end-to-end property tests
  - [x] 13.1 Create `tests/converter.property.test.ts` covering Properties 6–9
    - **Property 6**: output-block containment (synthetic input from rule patterns → all output in expected blocks)
    - **Property 7**: determinism (same input + pack → identical output)
    - **Property 8**: idempotency (already-converted Unicode input passes through unchanged)
    - **Property 9**: unmatched glyph accounting (unmatchedGlyphs.length equals count of recorded pass-throughs)
    - Each property with `numRuns: 1000`
    - **Validates: Requirements 4.7, 4.9, 9.7**

- [x] 14. Checkpoint — pure logic and property tests
  - Ensure all unit tests and property tests pass for `prettyPrinter`, `docxExtractor`, `inputBuffer`, `testUtils`, and `converter.property.test.ts`; ask the user if any questions arise.

- [x] 15. Create i18n strings file
  - [x] 15.1 Create `src/i18n/en.ts` exporting a typed `const strings` object
    - Cover: app title, subtitle, all button labels, all error messages (char limit, file type, file size, empty doc, malformed doc, encoding not found including "Not legacy text", clipboard fail, Séance Mode errors), all status messages (file loaded, conversion success, "Full conversion — no unmatched glyphs", copy confirmed, beta label), ARIA labels for all interactive controls, ARIA live region announcements
    - _Requirements: 8.1, 8.3, 8.5_

- [x] 16. Implement Halloween theme and global styles
  - [x] 16.1 Create `src/styles/theme.css` with CSS custom properties
    - Define `--color-bg`, `--color-accent-orange`, `--color-accent-purple`, `--color-accent-bone`, `--font-mono`
    - Ensure all text colour pairs meet WCAG 2.1 AA contrast ratios (Req 7.7)
    - Define `@media (prefers-reduced-motion: reduce)` rules that suppress all animation (Req 7.8)
    - _Requirements: 7.1, 7.7, 7.8_
  - [x] 16.2 Add typewriter character-reveal CSS animation and Web Audio sound
    - Animation: `stepMs = Math.max(20, Math.floor(3000 / outputLength))` so total duration ≤ 3 s (Req 7.3)
    - Sound: implement `playTypewriterClick()` using Web Audio API — short exponential-decay oscillator burst; no audio file assets (Req 7.4)
    - Suppress animation and skip sound under `prefers-reduced-motion` (Req 7.8)
    - _Requirements: 7.3, 7.4, 7.5, 7.8_

- [x] 17. Implement UI components
  - [x] 17.1 Create `src/ui/components/HauntedHeader.tsx`
    - Display title "Necroglyph" and subtitle; visible without scroll at ≥ 600 px viewport height (Req 7.6)
    - _Requirements: 7.6, 8.5_
  - [x] 17.2 Create `src/ui/components/AriaLiveRegion.tsx`
    - Visually-hidden `<div aria-live="polite">` and `<div aria-live="assertive">`
    - _Requirements: 8.3_
  - [x] 17.3 Create `src/ui/components/TextInputArea.tsx`
    - Bind to `InputBufferManager`; on paste run `decodeCP1252` on clipboard bytes (Req 1.5)
    - Show char-limit error adjacent to textarea (Req 1.3); ARIA label from `en.ts`; monospace font (Req 7.2)
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 7.2, 8.1_
  - [x] 17.4 Create `src/ui/components/FileUploadZone.tsx`
    - Drag-and-drop zone + file picker (Req 2.1)
    - `.txt` upload: `FileReader` as `ArrayBuffer` → `decodeCP1252` → populate Input Buffer (Req 2.2)
    - `.docx` upload: `DocxExtractor` → populate Input Buffer + store `fontHint` (Req 2.3, 2.4)
    - Error on unsupported extension (Req 2.5), file > 10 MB (Req 2.6), empty doc (Req 2.8)
    - Show filename + character count on success (Req 2.7)
    - Return keyboard focus to upload zone after dialog dismissed (Req 8.4)
    - ARIA label from `en.ts` (Req 8.1)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 8.1, 8.4_
  - [x] 17.5 Create `src/ui/components/EncodingSelector.tsx`
    - Render `DetectionResult[]`; show "Beta" label for `verificationStatus: 'beta'` (Req 4.5)
    - Show "Not legacy text — encoding could not be identified" + Séance Mode control when `notLegacyText || lowConfidence` (Req 3.3, 3.8)
    - ARIA label from `en.ts` (Req 8.1)
    - _Requirements: 3.1, 3.3, 3.8, 4.4, 4.5, 8.1_
  - [x] 17.6 Create `src/ui/components/ConversionOutput.tsx`
    - Scrollable read-only output area using monospace font (Req 5.1, 7.2)
    - Display char count and unmatched count (Req 5.2)
    - "Full conversion — no unmatched glyphs" indicator when `unmatchedCount === 0` (Req 5.7)
    - Warning + "Show report" button when `unmatchedCount > 0` (Req 5.8)
    - "Copy to clipboard" with success/failure feedback (Req 5.3, 5.9)
    - "Download as .txt" triggering UTF-8 download (Req 5.4, 5.5)
    - Trigger character-reveal animation and Web Audio typewriter click on completion (Req 7.3, 7.4, 7.5)
    - ARIA labels from `en.ts`; announce completion via `AriaLiveRegion polite` (Req 8.1, 8.3)
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.7, 5.8, 5.9, 7.2, 7.3, 7.4, 7.5, 8.1, 8.3_
  - [x] 17.7 Create `src/ui/components/ConversionReport.tsx`
    - Collapsible list of unmatched glyphs: 1-based position + code point value (Req 5.8)
    - _Requirements: 5.8_
  - [x] 17.8 Create `src/ui/hooks/useDetection.ts`
    - Wrap `Detector.detect()`; pass `fontHint` from `InputBufferManager.getFontHint()`; manage loading state (Req 3.4, 3.10)
    - _Requirements: 3.1, 3.4, 3.10_
  - [x] 17.9 Create `src/ui/hooks/useConversion.ts`
    - Orchestrate Converter + PrettyPrinter; abort if no pack selected (Req 9.8); surface errors via `assertive` ARIA region (Req 8.3)
    - _Requirements: 4.6, 4.7, 5.1, 5.2, 8.3, 9.8_
  - [x] 17.10 Create `src/ui/hooks/useFileUpload.ts`
    - Route `.txt` to CP1252 decode and `.docx` to `DocxExtractor`; pass `fontHint` to `InputBufferManager`; surface errors via `assertive` ARIA region
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 8.3_
  - [x] 17.11 Create `src/ui/App.tsx`
    - Assemble components in tab order: `TextInputArea`, `FileUploadZone`, `EncodingSelector`, action buttons, `ConversionOutput` (Req 8.2)
    - Initialise `LanguagePackLoader` once at startup; import `src/styles/theme.css`
    - _Requirements: 4.1, 7.1, 8.2_
  - [x] 17.12 Create `src/main.tsx`
    - Bootstrap React 18; render `<App />` into `#root`

- [x] 18. Checkpoint — UI and full application
  - Ensure all unit tests and snapshot tests pass; verify keyboard tab order in a browser; check ARIA labels are present; ask the user if any questions arise.

- [ ] 19. Build configuration, deployment files, and Kiro tooling
  - [x] 19.1 Create `index.html` with `<div id="root">`, `<meta charset="utf-8">`, viewport meta, page title "Necroglyph"
    - _Requirements: 7.6_
  - [x] 19.2 Add `vercel.json` configuring static build output from `dist/` and the `api/` serverless functions directory
    - _Requirements: 6.1_
  - [x] 19.3 Create `README.md` documenting project setup, `npm run dev`, `npm run build`, `npm test`, `npm run verify`, language pack contribution guide, and the `SEANCE_API_KEY` env var
    - Include an attribution section crediting `akuruAI/Pandukabhaya` (MIT License) as the FM Abhaya mapping data source
    - _Requirements: 4.8, 10.4_
  - [x] 19.4 Create `.kiro/hooks/verify-on-pack-save.json` — PostFileSave hook
    - Trigger: `PostFileSave`, matcher: `language-packs/`, action: `npm run verify`
    - _Requirements: 11.1_
  - [x] 19.5 Create `.kiro/steering/language-pack-format.md`
    - Front-matter: `inclusion: fileMatch`, `fileMatchPattern: 'language-packs/**'`
    - Body: required folder structure, `rules.json` schema, `metadata.json` schema (including `sourceReference`), `golden-tests.json` format, `signature.json` format, `postProcess.ts` contract, verification criteria
    - _Requirements: 11.2_
  - [x] 19.6 Create `.kiro/settings/mcp.json` with `mcp-server-fetch`
    - Configure `mcp-server-fetch` via `uvx mcp-server-fetch@latest`; `disabled: false`; no API keys in file
    - Document in `README.md` how the server is used: fetch Sinhala Unicode block chart from `https://www.unicode.org/charts/PDF/U0D80.pdf`, CLDR Sinhala exemplar data from `https://raw.githubusercontent.com/unicode-org/cldr/main/common/main/si.xml`, and Pandukabhaya README from `https://raw.githubusercontent.com/akuruAI/Pandukabhaya/main/README.md`
    - _Requirements: 11.3_

- [ ] 20. Implement Séance Mode server function (stretch goal)
  - [ ] 20.1* Create `api/seance.ts` — serverless function handler
    - Vercel/Netlify edge-compatible POST handler
    - Read `process.env.SEANCE_API_KEY`; HTTP 503 if absent (Req 6.1)
    - Zod validate: `{ input: string (≤50 000 chars), detectedEncoding: string | null, bomPresent: boolean }` (Req 6.6)
    - HTTP 400 if `input.length > 50_000` (Req 6.2)
    - `Promise.race` with 30-second `AbortController` timeout; HTTP 504 on timeout (Req 6.5)
    - Return `{ mapping: string; confidencePct: number }` on success (Req 6.3)
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6_
  - [ ] 20.2* Create `src/ui/components/SeanceModePanel.tsx`
    - Show when `notLegacyText || lowConfidence` (Req 3.3)
    - Experimental disclaimer before AI output (Req 6.4); confidence as integer % 0–100 (Req 6.3)
    - Error + retry control on timeout/error (Req 6.5); disable retry after 3 failures (Req 6.7)
    - Client-side 50 000-char guard (Req 6.2)
    - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.7_

- [ ] 21. Final checkpoint
  - Run `npm test`; confirm all tests pass
  - Run `npm run verify`; confirm all Language Pack Golden_Test_Pairs and property tests pass
  - Run `npm run build`; confirm bundle compiles without errors
  - Confirm `.kiro` is not in `.gitignore` and hook/steering/MCP files are present
  - Ask the user if any questions arise.

---

## Notes

- Tasks marked with `*` are optional stretch-goal tasks (Séance Mode) and can be skipped for the core MVP
- Property-based tests are required (not optional); each references a numbered property from the design document
- FM Abhaya mapping data comes from the MIT-licensed Pandukabhaya project (`akuruAI/Pandukabhaya`); copy `fm_abhaya.json` and the MIT LICENSE verbatim — do NOT modify the mapping data
- DL-Manel is deferred: do not add mapping data or mark it verified until a licence-compatible source is identified
- Detector must score ASCII-only input (it does NOT auto-reject it) — FM Abhaya text is commonly pure ASCII
- FM Abhaya ships as `beta`; becomes `verified` only after all Golden_Test_Pairs pass
- The project lives at the workspace root — `.kiro/` is at the repo root and committed to version control

---

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0,  "tasks": ["2.1"] },
    { "id": 1,  "tasks": ["2.2", "3.1", "4.1"] },
    { "id": 2,  "tasks": ["3.2", "4.2", "5.1", "5.5"] },
    { "id": 3,  "tasks": ["5.2", "5.3", "5.4", "5.6", "5.7", "5.9", "6.1"] },
    { "id": 4,  "tasks": ["5.8", "6.2", "6.3", "6.4", "6.5", "6.6", "7.1", "7.2"] },
    { "id": 5,  "tasks": ["6.7", "7.3", "7.4", "7.5", "7.6", "7.7", "9.1", "11.1"] },
    { "id": 6,  "tasks": ["9.2", "9.3", "10.1", "11.2", "12.1", "12.2"] },
    { "id": 7,  "tasks": ["10.2", "13.1"] },
    { "id": 8,  "tasks": ["15.1"] },
    { "id": 9,  "tasks": ["16.1", "16.2"] },
    { "id": 10, "tasks": ["17.1", "17.2"] },
    { "id": 11, "tasks": ["17.3", "17.4", "17.5", "17.6", "17.7", "17.8", "17.9", "17.10"] },
    { "id": 12, "tasks": ["17.11", "17.12"] },
    { "id": 13, "tasks": ["19.1", "19.2", "19.3", "19.4", "19.5", "19.6"] },
    { "id": 14, "tasks": ["20.1", "20.2"] }
  ]
}
```
