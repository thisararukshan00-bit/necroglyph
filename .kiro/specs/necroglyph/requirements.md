# Requirements Document

## Introduction

Necroglyph is a static web application that rescues text trapped in legacy (pre-Unicode) font encodings and converts it to proper Unicode. Archivists, students, journalists, and communities working with old Sinhala, Tamil, Hindi, and Burmese documents paste or upload their files and receive properly encoded Unicode output that is searchable, copyable, and future-proof. The application uses pluggable language packs for each encoding, ships with a Halloween-themed "haunted typewriter" UI, and includes a stretch-goal "Séance mode" for AI-assisted decipherment of unknown encodings. All conversion logic is verified with property-based tests (Vitest + fast-check).

## Glossary

- **Necroglyph**: The web application described in this document.
- **Legacy_Encoding**: A pre-Unicode, font-based encoding scheme where code points map to glyphs in a proprietary font rather than Unicode characters (e.g., FM Abhaya, DL-Manel).
- **Language_Pack**: A self-contained folder containing the rewrite rules, metadata, golden test pairs, and tests for a single Legacy_Encoding.
- **Rewrite_Rule**: An ordered pair `(legacyPattern: string, unicodeReplacement: string)` where both sides may be one or more code points; rules are applied in declaration order using longest-match semantics.
- **Post_Processor**: A per-Language_Pack step that runs after all Rewrite_Rules have been applied to reorder pre-base vowel signs and resolve conjunct/ligature forms into canonical Unicode sequences.
- **Detector**: The subsystem that analyses input text and produces a ranked list of candidate encodings with confidence scores, using distinctive-character and bigram features.
- **Converter**: The subsystem that applies a Language_Pack's Rewrite_Rules and Post_Processor to transform Legacy_Encoding text into Unicode.
- **Golden_Test_Pair**: A developer-supplied example consisting of a known legacy input string and its certified correct Unicode output, used to validate a Language_Pack.
- **Confidence_Score**: A value in the range [0, 1] produced by the Detector indicating how likely a given encoding matches the input text.
- **Seance_Mode**: An AI-assisted decipherment feature that attempts to identify and convert text whose encoding is not covered by any installed Language_Pack.
- **Pretty_Printer**: The component that serialises internal Unicode strings back to a canonical UTF-8 text representation for download.
- **Input_Buffer**: The in-memory representation of text submitted for conversion, whether pasted directly or extracted from an uploaded file, stored as a UTF-16 JS string decoded from Windows-1252 bytes.
- **Supported_File_Types**: `.txt` and `.docx` files accepted for upload.
- **CP1252**: Windows code page 1252, the byte encoding used when reading `.txt` files containing legacy Sinhala font data.

---

## Requirements

### Requirement 1: Text Input

**User Story:** As an archivist, I want to paste legacy-encoded text directly into the application, so that I can convert short snippets without needing to create a file.

#### Acceptance Criteria

1. THE Necroglyph SHALL provide a text area where users can paste raw text.
2. WHEN a user pastes or types text into the text area, THE Necroglyph SHALL update the Input_Buffer within 100 ms.
3. IF the Input_Buffer reaches 500 000 characters, THEN THE Necroglyph SHALL display an error message indicating the character limit has been reached adjacent to the text area, retain all characters already in the Input_Buffer, and reject any additional characters until the Input_Buffer size drops below 500 000 characters.
4. THE Necroglyph SHALL preserve the exact character sequence of pasted text, including all whitespace and punctuation, without any normalisation or whitespace collapsing until the user actuates a detect or convert action.
5. WHEN a user pastes text into the text area, THE Necroglyph SHALL interpret the pasted characters as CP1252-derived glyph codes and preserve byte values 0x80–0xFF unchanged in the Input_Buffer; standard ASCII characters (0x00–0x7F) SHALL be passed through without modification.

---

### Requirement 2: File Upload

**User Story:** As a journalist, I want to upload a `.txt` or `.docx` file containing legacy-encoded text, so that I can convert full documents without copy-pasting.

#### Acceptance Criteria

1. THE Necroglyph SHALL accept file uploads via a drag-and-drop zone and a file picker button.
2. WHEN a `.txt` file is uploaded, THE Necroglyph SHALL decode the file bytes as CP1252 (Windows-1252) and populate the Input_Buffer with the resulting character string, replacing any existing Input_Buffer content.
3. WHEN a `.docx` file is uploaded, THE Necroglyph SHALL extract the paragraph text content from the document body, concatenate it in document order separated by single LF characters (`\n`), preserve all whitespace within paragraphs exactly as stored, and populate the Input_Buffer with that content, replacing any existing Input_Buffer content. Table cells SHALL be excluded from extraction.
4. WHEN a `.docx` file is uploaded, THE Necroglyph SHALL inspect the font name declared in each run's properties and, where a recognised legacy font name is present (e.g., "FM Abhaya", "DL-Manel"), record that font name as a detection hint alongside the Input_Buffer.
5. IF a file with an extension other than `.txt` or `.docx` is uploaded, THEN THE Necroglyph SHALL display an error message identifying the unsupported file type and shall not modify the Input_Buffer.
6. IF a file exceeds 10 MB in size as reported by the file system before processing, THEN THE Necroglyph SHALL display an error message indicating the file size limit and shall not modify the Input_Buffer.
7. WHEN a file is successfully loaded, THE Necroglyph SHALL display the file name and the count of characters populated in the Input_Buffer.
8. IF a `.docx` file contains no extractable paragraph text, THEN THE Necroglyph SHALL display an error message indicating the document is empty and shall not modify the Input_Buffer.

---

### Requirement 3: Encoding Detection

**User Story:** As a student, I want the application to automatically identify which legacy encoding my text uses, so that I do not need to know the encoding name myself.

#### Acceptance Criteria

1. WHEN the user triggers detection, THE Detector SHALL analyse the Input_Buffer and return a ranked list of between 1 and 10 candidate encodings, each accompanied by a Confidence_Score in the range [0.0, 1.0].
2. THE Detector SHALL rank candidates in descending order of Confidence_Score; where two candidates share the same Confidence_Score, THE Detector SHALL order them alphabetically by encoding name.
3. IF no installed Language_Pack produces a Confidence_Score above 0.1, THEN THE Detector SHALL display a message indicating "Not legacy text — encoding could not be identified" and present a control that allows the user to activate Seance_Mode.
4. IF the Input_Buffer contains between 1 and 10 000 characters and the detection is run in a browser whose engine was released within the last 3 years, THEN THE Detector SHALL complete analysis and return results within 500 ms.
5. THE Detector SHALL return at least one candidate encoding for any non-empty Input_Buffer.
6. IF Input_Buffer B is a strict superset of Input_Buffer A and B contains at least one additional character that is in the distinctive-character set of a given Language_Pack P but not present in A, THEN THE Detector SHALL produce a Confidence_Score for P in B that is greater than or equal to the Confidence_Score produced for A.
7. THE Detector SHALL return identical ranked results when invoked with the same Input_Buffer and the same set of installed Language_Packs, regardless of invocation count or order.
8. IF the Input_Buffer consists entirely of printable ASCII characters (code points 0x20–0x7E) with no code points above 0x7F, THEN THE Detector SHALL still score each installed Language_Pack using the bigram and distinctive-pattern features (e.g. occurrence of `%`, `,`, `;`, `>`, `<` inside word-like sequences as legacy vowel/symbol patterns, versus a standard English letter-bigram profile); THE Detector SHALL NOT automatically assign a Confidence_Score of 0.0 or return "Not legacy text" solely because the input is ASCII-only.
9. THE Detector SHALL use both distinctive-character frequency scoring and bigram (character-pair) frequency scoring derived from each Language_Pack's signature data, combining the two scores into the final Confidence_Score.
10. WHERE a font-name detection hint was recorded during `.docx` upload (Req 2.4), THE Detector SHALL boost the Confidence_Score of the matching Language_Pack by a fixed additive bonus of 0.3, capped at 1.0.
11. THE Necroglyph SHALL provide a manual encoding-override control that allows the user to select any installed Language_Pack directly, bypassing the Detector's ranked list, so that the user can convert text when automatic detection produces an incorrect or low-confidence result.

---

### Requirement 4: Language Packs

**User Story:** As a developer, I want language packs to be self-contained and pluggable, so that I can add or update an encoding without modifying core application code.

#### Acceptance Criteria

1. WHEN the Necroglyph starts, THE Necroglyph SHALL scan the `language-packs/` directory and load every sub-folder found there as a Language_Pack, ignoring sub-folders that are missing either the rules file or the metadata file.
2. EACH Language_Pack SHALL contain a rules file providing the conversion data in one of two layouts: (a) a Pandukabhaya-compatible layout with `mappings.rules` (ordered substitution pairs applied first), `mappings.singles` (single-character mappings), and `mappings.combos` (multi-character combination mappings); or (b) a flat `rules` array of ordered rewrite pairs. The rules list (across all sections) SHALL contain between 1 and 4 096 entries total.
3. EACH Language_Pack SHALL contain a metadata file declaring: encoding name (1–64 characters), display name (1–128 characters), language, script, verification status (`verified` or `beta`), pack version in the format MAJOR.MINOR.PATCH, and the source reference (a URL or bibliographic citation documenting the origin of the mapping data).
4. WHERE a Language_Pack is marked `verified`, THE Necroglyph SHALL display the encoding name without any qualification.
5. WHERE a Language_Pack is marked `beta`, THE Necroglyph SHALL display the label "Beta" next to the encoding name in all UI surfaces.
6. WHEN the Converter processes the Input_Buffer using the active Language_Pack, THE Converter SHALL apply Rewrite_Rules in declaration order using longest-match greedy scanning, then pass the result through the Language_Pack's Post_Processor, and complete the full transformation within 2 seconds for an Input_Buffer of up to 100 000 characters.
7. IF a character or character sequence in the Input_Buffer matches no Rewrite_Rule pattern in the active Language_Pack, THEN THE Converter SHALL emit the original character(s) unchanged (pass-through), recording each unmatched code point and its zero-based position in the conversion report. ASCII characters (0x00–0x7F) and standard Unicode whitespace and punctuation SHALL always pass through without being counted as errors.
8. THE Necroglyph SHALL ship with a Language_Pack for Sinhala FM Abhaya. The FM Abhaya mapping data SHALL be derived from the MIT-licensed Pandukabhaya project (`akuruAI/Pandukabhaya`); the pack folder SHALL contain a copy of the Pandukabhaya MIT LICENSE file and an ATTRIBUTION.md crediting `akuruAI/Pandukabhaya`. The FM Abhaya pack SHALL be marked `verified` once all its Golden_Test_Pairs pass. THE Necroglyph SHALL include a placeholder Language_Pack folder for Sinhala DL-Manel marked `beta`; the DL-Manel pack SHALL NOT be marked `verified` until a licence-compatible mapping source is identified and its Golden_Test_Pairs are independently verified.
9. THE Converter SHALL be a pure function with no side effects, so that property-based tests can invoke it with arbitrary inputs.
10. IF a Language_Pack sub-folder is present but its metadata file declares a verification status other than `verified` or `beta`, THEN THE Necroglyph SHALL skip that Language_Pack and record an error indicating the pack name and the invalid status value.
11. IF two or more Language_Packs declare the same encoding name, THEN THE Necroglyph SHALL load only the pack with the highest version number and record a warning indicating the duplicate encoding name and the version that was skipped.
12. EACH Language_Pack SHALL include at least five Golden_Test_Pairs, each specifying a legacy input string and its certified correct Unicode output string; a Language_Pack MAY be marked `verified` only when all of its Golden_Test_Pairs pass.
13. THE Necroglyph SHALL provide a `verify` CLI command that runs all Language_Pack Golden_Test_Pairs and property tests and exits with a non-zero code if any pair or test fails.

---

### Requirement 5: Conversion Output

**User Story:** As an archivist, I want to see the Unicode result immediately after conversion and be able to copy or download it, so that I can use the text in other applications.

#### Acceptance Criteria

1. WHEN conversion completes, THE Necroglyph SHALL display the Unicode output text in a scrollable, read-only output area without truncating any characters.
2. WHEN conversion completes, THE Necroglyph SHALL display the number of characters converted and the number of pass-through (unmatched) code points recorded.
3. WHEN the user activates "Copy to clipboard", THE Necroglyph SHALL copy the full Unicode output text to the system clipboard and display a confirmation message indicating the copy succeeded.
4. WHEN the user activates "Download as .txt", THE Necroglyph SHALL trigger a file download named using the source input filename with a `.txt` extension, or `output.txt` if no source filename is available.
5. WHEN the user activates "Download as .txt", THE Pretty_Printer SHALL serialise the Unicode output to a UTF-8 byte sequence such that decoding the downloaded file as UTF-8 yields the original Unicode output without errors.
6. THE Pretty_Printer SHALL, for every Unicode string S produced by the Converter, produce a byte sequence B such that decoding B as UTF-8 yields S. *(Round-trip property — verifiable with fast-check.)*
7. IF conversion produces zero unmatched code points, THEN THE Necroglyph SHALL display a visible success indicator with the text "Full conversion — no unmatched glyphs".
8. IF conversion produces one or more unmatched code points, THEN THE Necroglyph SHALL display a visible warning indicator and a button that, when activated, shows the conversion report listing each unmatched code point by its 1-based position index in the input and its original code point value.
9. IF the system clipboard is unavailable or the clipboard write operation fails, THEN THE Necroglyph SHALL display an error message indicating that the copy failed and the user should copy the output text manually.

---

### Requirement 6: Séance Mode (AI-Assisted Decipherment)

**User Story:** As a community member with documents in an unrecognised encoding, I want an AI-assisted mode that attempts to decode my text, so that I can recover content even when no language pack exists.

#### Acceptance Criteria

1. WHERE Seance_Mode is enabled, THE Necroglyph SHALL accept an Input_Buffer of up to 50 000 characters and send it to a server function for AI-assisted analysis; the server function SHALL retrieve the AI API key from an environment variable and SHALL NOT expose the key to the client.
2. WHERE Seance_Mode is enabled and the Input_Buffer exceeds 50 000 characters, THE Necroglyph SHALL display an error message indicating the input size limit for Seance_Mode and shall not send the Input_Buffer to the server function.
3. WHERE Seance_Mode is enabled, WHEN the server function returns a result, THE Necroglyph SHALL display the AI-suggested Unicode mapping alongside a confidence indicator expressed as an integer percentage between 0 and 100.
4. WHERE Seance_Mode is enabled, THE Necroglyph SHALL label all AI-produced output with a disclaimer indicating the output is experimental and accuracy has not been verified, displayed before the output.
5. IF the server function returns an error or does not respond within 30 seconds, THEN THE Necroglyph SHALL display an error message and present a retry control to the user.
6. WHERE Seance_Mode is enabled, THE Necroglyph SHALL transmit only the Input_Buffer content and the detected encoding name and byte-order mark presence flag to the server function, and SHALL NOT transmit any other user data.
7. IF the user has activated the retry control three times without a successful response, THEN THE Necroglyph SHALL disable the retry control and display a message indicating that Seance_Mode is temporarily unavailable.

---

### Requirement 7: Haunted Typewriter UI (Halloween Theme)

**User Story:** As a user, I want a visually distinctive Halloween-themed interface, so that the application is memorable and thematically cohesive with the Kiroween hackathon.

#### Acceptance Criteria

1. THE Necroglyph SHALL apply a dark background colour with orange, deep purple, and bone white as accent colours to all interactive controls, text labels, borders, and focus indicators throughout the interface.
2. THE Necroglyph SHALL render all input and output text areas using a single monospace font family for all characters displayed within those areas.
3. WHEN text conversion completes, THE Necroglyph SHALL display a character-reveal animation in the output area in which converted characters appear sequentially; the total animation duration SHALL NOT exceed 3 seconds regardless of output length, and no individual character step SHALL be faster than 20 milliseconds.
4. THE Necroglyph SHALL produce the typewriter-key sound effect using the Web Audio API with a programmatically generated waveform; no audio file assets requiring a licence SHALL be included in the repository.
5. IF the operating system audio permission is granted, WHEN text conversion completes, THE Necroglyph SHALL play the typewriter-key sound effect lasting no longer than 3 seconds.
6. THE Necroglyph SHALL display the application title "Necroglyph" and a subtitle in the page header area that is visible without scrolling on viewport heights of 600 pixels or greater.
7. THE Necroglyph SHALL meet WCAG 2.1 AA colour-contrast requirements for all text elements despite the dark theme.
8. WHERE a user has enabled the operating-system reduced-motion preference, THE Necroglyph SHALL suppress animated effects and provide static equivalents.

---

### Requirement 8: Accessibility and Internationalisation

**User Story:** As a user with a screen reader, I want all interactive elements to be labelled and navigable by keyboard, so that I can use the application without a mouse.

#### Acceptance Criteria

1. THE Necroglyph SHALL provide ARIA labels for all interactive controls, including the text input area, file upload zone, encoding selector, and action buttons.
2. THE Necroglyph SHALL support full keyboard navigation across all controls such that every interactive element is reachable via Tab and Shift+Tab, activatable via Enter or Space, and presented in a tab order that follows the visual reading flow: text input area, file upload zone, encoding selector, then action buttons.
3. WHEN a conversion completes successfully, THE Necroglyph SHALL announce the completion via an ARIA live region with politeness level `polite`. IF a conversion or file operation results in an error, THEN THE Necroglyph SHALL announce the error via an ARIA live region with politeness level `assertive`, without requiring the user to move focus manually.
4. WHEN a file upload dialog is dismissed, THE Necroglyph SHALL return keyboard focus to the file upload zone that triggered the dialog.
5. THE Necroglyph SHALL render the application interface in English; all user-visible strings SHALL be defined in a single localisation file to enable future translation.

---

### Requirement 9: Parser and Serialiser Correctness

**User Story:** As a developer, I want parsing and serialisation to be verified with property tests, so that no data is silently lost or corrupted in the conversion pipeline.

#### Acceptance Criteria

1. THE Necroglyph SHALL include a DOCX text extractor that parses `.docx` binary format and returns a plain-text string containing only the document's body paragraph text, with all images, embedded objects, headers, footers, and table cells omitted.
2. WHEN a `.docx` file is extracted, THE Necroglyph SHALL preserve paragraph breaks as single LF characters (`\n`) and preserve all whitespace within paragraphs exactly as stored, without collapsing or normalising any whitespace sequences.
3. IF a `.docx` file is malformed, password-protected, or otherwise unreadable, THEN THE Necroglyph SHALL abort extraction and return an error indicating the file could not be parsed, without returning a partial result.
4. THE Pretty_Printer SHALL accept any Unicode string up to 10 000 000 code points in length, excluding lone surrogate code points (U+D800–U+DFFF), and produce a UTF-8 byte sequence.
5. IF the input string passed to the Pretty_Printer contains a lone surrogate code point (U+D800–U+DFFF), THEN THE Pretty_Printer SHALL reject the input and return an error indicating an invalid Unicode code point, without producing any output bytes.
6. WHEN the Pretty_Printer produces a UTF-8 byte sequence from a Unicode string S, THE Necroglyph SHALL ensure that decoding that byte sequence as UTF-8 yields a string identical to S, character-for-character. *(Round-trip property — verifiable with fast-check.)*
7. WHEN the full conversion pipeline processes an Input_Buffer using an installed Language_Pack, THE Necroglyph SHALL produce a Unicode string whose code points all belong to the expected Unicode block(s) declared by that Language_Pack, to standard Unicode whitespace and punctuation ranges, or to the ASCII range (U+0000–U+007F). *(Output-block containment property — verifiable with fast-check using synthesised inputs.)*
8. IF no installed Language_Pack is selected when the user triggers conversion, THEN THE Necroglyph SHALL abort the conversion and return an error indicating no encoding was selected, without producing a partial Unicode string.

---

### Requirement 10: Language Pack Tests

**User Story:** As a developer contributing a new language pack, I want a standard test harness, so that I can verify my mapping data before publishing.

#### Acceptance Criteria

1. EACH Language_Pack SHALL include a test file containing its Golden_Test_Pairs (at least five), where each pair specifies a legacy input string and its certified correct Unicode output string, and the examples collectively cover at least three distinct Unicode code-point ranges within the Language_Pack's expected output block.
2. THE Necroglyph SHALL provide a shared test utility that, given a Language_Pack, automatically executes the output-block containment property and the determinism property using fast-check with at least 1 000 generated samples per property.
3. WHEN a Language_Pack's test file is run, THE test runner SHALL write a pass or fail result for each Golden_Test_Pair and for each property test to standard output before the process exits.
4. THE Necroglyph SHALL provide a `verify` CLI command (npm script) that runs all Language_Pack tests and exits with a non-zero code if any pack fails.
5. IF a Language_Pack's test file is absent or cannot be parsed, THEN THE Necroglyph `verify` command SHALL exit with a non-zero code and write an error message to standard error identifying the affected Language_Pack by name.

---

### Requirement 11: Developer Tooling (Kiro Hooks, Steering, MCP)

**User Story:** As a developer working on the project, I want the repository to include Kiro hooks, a language-pack steering file, and an MCP configuration, so that the development environment automates repetitive checks and surfaces relevant context automatically.

#### Acceptance Criteria

1. THE repository SHALL include a Kiro hook that triggers on `PostFileSave` events matching `language-packs/**` and runs `npm run verify`, reporting pass/fail output to the developer.
2. THE repository SHALL include a Kiro steering file at `.kiro/steering/language-pack-format.md` with `inclusion: fileMatch` and `fileMatchPattern: 'language-packs/**'`, documenting the required structure of a Language_Pack folder (rules file schema, metadata schema, Golden_Test_Pair format, and verification criteria).
3. THE repository SHALL include a Kiro MCP configuration at `.kiro/settings/mcp.json` pre-configured with `mcp-server-fetch` (run via `uvx mcp-server-fetch@latest`), `disabled: false`, and no API keys stored in the file. This server SHALL be used during development to fetch Unicode character block definitions from `https://www.unicode.org/charts/`, CLDR language data from `https://cldr.unicode.org/`, and the Pandukabhaya source repository at `https://github.com/akuruAI/Pandukabhaya`, enabling Kiro to look up canonical Sinhala Unicode code points and verify mapping correctness on demand.
4. THE repository SHALL NOT add `.kiro` to `.gitignore`; the `.kiro` directory and all its contents SHALL be committed to version control.
