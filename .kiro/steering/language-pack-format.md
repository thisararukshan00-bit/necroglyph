---
inclusion: fileMatch
fileMatchPattern: 'language-packs/**'
---

# Language pack format

Each pack is one folder, `language-packs/<folder>/`. The rules below are split by who enforces them. Group 1 is enforced when the app loads packs, group 2 by tests and `npm run verify`, group 3 is guidance only.

## 1. Enforced by the loader

Source: `src/languagePacks/loader.ts`. A pack that breaks a rule here is skipped with a `console.error` and does not appear in the registry.

### Files the loader reads

The loader discovers packs with Vite globs over `language-packs/*/`.

| File | Loader behaviour |
|---|---|
| `metadata.json` | Required. Missing or not an object: pack skipped |
| `fm_abhaya.json` or `rules.json` | One is required. `fm_abhaya.json` wins if both exist. Missing: pack skipped |
| `signature.json` | Optional. Missing or malformed gives empty `distinctiveChars` and `distinctiveBigrams`. Non-number chars and non-string bigrams are dropped silently |
| `golden-tests.json` | Optional. Missing or malformed gives zero pairs. Entries without string `legacy` and `unicode` are dropped silently |

The loader does not read `postProcess.ts`. It sets `postProcess` to identity. `LICENSE`, `ATTRIBUTION.md` and `tests/` are never read by the loader.

### metadata.json

- `encodingName`: non-empty string, at most 64 chars. This is the registry key.
- `displayName`, `language`, `script`: non-empty strings.
- `verificationStatus`: exactly `"verified"` or `"beta"`.
- `version`: must be a string. The loader parses it leniently: missing or non-numeric parts count as 0. It does not reject a value that is not `MAJOR.MINOR.PATCH`.
- `sourceReference`: optional for loading. A non-string value becomes an empty string.

### Duplicate encodingName

Not an error. Folders are processed in sorted order. The pack with the higher version wins. On a tie, the earlier folder in sort order wins. A `console.warn` is logged for the loser.

### Mapping file

- `rules`, `singles` and `combos` sit either under a top-level `mappings` object or at the root. Each section is optional.
- Each section is a key-to-value object or an array of `{ "legacy", "unicode" }`. All values must be strings, otherwise the pack is skipped as malformed.
- Total entries across the three sections must be 1-4096.
- Key order in an object section is preserved and matters for `rules`.

### Fixed by the loader

- `expectedUnicodeBlocks` is hard-coded to the Sinhala block U+0D80-0DFF for every pack. A non-Sinhala pack needs a loader change before output-block tests make sense for it.

## 2. Enforced by tests and `npm run verify`

### `scripts/verify.ts`

- `language-packs/` must exist and contain at least one folder.
- Every folder needs at least one `tests/*.test.ts`. A folder without one fails verify.
- All collected pack test files run in one Vitest run. Verify exits 0 only if every pack has tests and Vitest passes.

### Helpers in `src/languagePacks/testUtils.ts`

Every pack test should use these, imported with a relative path. They are not enforced by name, but verify only checks that a test file exists, and these helpers hold the real checks.

```ts
const { pack, pairs } = await loadPackForTests('<encodingName>');
runGoldenTests(pack, pairs);
runOutputBlockProperty(pack, 1000);
runDeterminismProperty(pack, 1000);
```

- `loadPackForTests` throws if the pack fails to load. This is how a loader rejection (group 1) becomes a verify failure.
- `runGoldenTests`: at least 5 golden pairs. So a missing `golden-tests.json` loads fine but fails the pack's test. Each pair must convert exactly to `unicode` with `unmatchedCount` 0.
- `runOutputBlockProperty`: output code points must be ASCII, ZWJ (U+200D), inside `expectedUnicodeBlocks`, whitespace or punctuation. Mapping values that are not allowed (bullets, symbols) are excluded from the generated inputs, not rejected. The pack needs at least one allowed key.
- `runDeterminismProperty`: converting the same input three times gives identical results.

### Pack-specific tests

- `language-packs/fm-abhaya/tests/fm-abhaya.test.ts` also requires golden pairs to cover at least 3 Sinhala sub-ranges: independent vowels U+0D85-0D96, consonants U+0D9A-0DC6, and vowel signs or al-lakuna U+0DCA-0DDF or U+0D82-0D83. This check lives in that test only. A new Sinhala pack must copy it to get the same coverage.
- `src/languagePacks/loader.realpack.test.ts` requires FM Abhaya golden data to be marked `"provenance": "synthetic"` on the file and every pair. Changing it to `real` means editing that test on purpose.

### Tooling test

- `tests/kiroTooling.test.ts` requires this file to keep the front matter `inclusion: fileMatch` and `fileMatchPattern: 'language-packs/**'`. It also checks the save-hook matcher against pack paths.

## 3. Conventions (guidance only, not enforced)

Nothing checks these. Follow them anyway.

### Layout

- `signature.json` is strongly advised. Without it the detector has no pack-specific evidence beyond the mapping keys.
- `postProcess.ts` is optional. Export `export const postProcess: PostProcessor = (intermediate) => ...` (a default export also works). `src/languagePacks/postProcessors.ts` links it to the pack by `encodingName`. Keep it pure and deterministic, and keep it as identity unless a failing golden pair requires logic.
- `LICENSE` and `ATTRIBUTION.md` are expected when the data derives from a third party. Keep them accurate.
- Name the test file `tests/<pack>.test.ts`.

### metadata.json

- Use `version` as `MAJOR.MINOR.PATCH`. Version comparison only behaves predictably in that form.
- Always fill `sourceReference` with where the mapping came from and its licence, even though the loader accepts a missing value.

### Mapping file

- The converter applies `rules` first, then longest match with `combos` tried before `singles`, then `postProcess`. A code point matching nothing is reported as unmatched. Order your data with that in mind.
- Layout follows Pandukabhaya.

### signature.json

- `distinctiveChars` is an array of code points (numbers). `distinctiveBigrams` is an array of two-character strings.
- The detector scores input by the density of these hits plus the pack's own mapping keys. Ordinary punctuation (`, . : ; ! ? %`) is weak evidence and counts only when a strong char or a bigram also appears. Prefer high-byte characters and bigrams unlikely in English.

### golden-tests.json

- Shape: `pairs` array of `{ "legacy", "unicode" }`, plus optional `id` and `provenance`. Mark each pair `provenance` as `synthetic` or `real`.

### Honesty and process

- Do not invent mapping data. Cite a documented source in `sourceReference`.
- The source licence must be compatible with the repo's MIT `LICENSE`.
- Use `verified` only when golden pairs pass AND come from real documents. Synthetic pairs justify `beta` only. Never claim accuracy that has not been tested. No test enforces this for new packs.
- Run `npm run verify` after every change. The save hook runs it for files under `language-packs/`.