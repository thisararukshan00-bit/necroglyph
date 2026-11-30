# Necroglyph

Necroglyph converts text typed in legacy (pre-Unicode) Sinhala fonts into Unicode, so old documents become searchable and copyable. Conversion is done by pluggable language packs, one folder per legacy encoding.

## Status

- **FM Abhaya (Sinhala): beta.** Its 15 golden test pairs are synthetic. They were generated from the mapping and visually checked against the font. Accuracy on real documents has not been verified.
- **DL-Manel (Sinhala): deferred placeholder.** No licence-compatible mapping source has been found, so it has no mapping data and its test is skipped.
- **Séance Mode (AI-assisted decipherment of unknown encodings)** is an optional stretch goal and is not implemented yet.

## Setup

Use a recent Node.js LTS release (`package.json` does not pin a version).

```
npm install
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the Vite dev server. |
| `npm run build` | Type-checks (`tsc --noEmit`), then builds with Vite into `dist/`. |
| `npm run preview` | Serves the built `dist/` locally. |
| `npm test` | Runs Vitest once, including fast-check property tests. |
| `npm run verify` | Runs every language pack's tests. Exits non-zero if a pack has no `tests/*.test.ts` or a test fails. |

## Using the app

1. Paste text, or load a `.txt` file (read as Windows-1252) or a `.docx` file. For `.docx`, only paragraph text is read and tables are skipped. A legacy font name found in the document is used as a detection hint.
2. Run Detect. If detection is not confident, choose the encoding manually.
3. Click Resurrect text to convert.
4. Copy the result, or download it as a UTF-8 `.txt` file.

Limits: 500,000 characters of text, 10 MB per file.

## Contributing a language pack

Each pack lives in `language-packs/<pack>/`:

| File | Required | Notes |
|---|---|---|
| `metadata.json` | yes | `encodingName` (1-64 chars, unique), `displayName`, `language`, `script`, `verificationStatus` (`"verified"` or `"beta"`), `version` (`MAJOR.MINOR.PATCH`), `sourceReference`. |
| `fm_abhaya.json` or `rules.json` | yes, one | Mapping data in the Pandukabhaya layout: `mappings.rules`, `mappings.singles`, `mappings.combos`, each a key-to-value object. `fm_abhaya.json` takes precedence if both exist. |
| `signature.json` | no | Detector evidence: `distinctiveChars` (code points) and `distinctiveBigrams`. |
| `golden-tests.json` | for `verify` | `pairs` of `{ "legacy", "unicode" }`. At least 5 pairs covering at least 3 Sinhala sub-ranges. |
| `postProcess.ts` | no | Named export `postProcess`. Must be pure and deterministic. |
| `tests/<pack>.test.ts` | yes | See below. |
| `LICENSE`, `ATTRIBUTION.md` | when data comes from a third party | Source licence and credit. |

A pack test uses the helpers in `src/languagePacks/testUtils.ts`:

```ts
const { pack, pairs } = await loadPackForTests('<encodingName>');
runGoldenTests(pack, pairs);
runOutputBlockProperty(pack, 1000);
runDeterminismProperty(pack, 1000);
```

Rules:

- The mapping source must be documented in `sourceReference` and its licence must be compatible with this repo's MIT license.
- A pack may be marked `verified` only after its golden pairs pass and they come from real documents. Synthetic pairs justify `beta` only.
- Run `npm run verify` after every change.

In Kiro, the steering file `.kiro/steering/language-pack-format.md` is loaded automatically when you edit files under `language-packs/`, and a hook runs `npm run verify` when a pack file is saved.

## Environment variables

- `SEANCE_API_KEY`: read only by the server function for the optional Séance Mode. Séance Mode is not implemented yet, so nothing uses it today.

Set it in your hosting provider's environment settings, or in a local `.env` file (gitignored). Never commit it. The browser never receives it.

## Deployment

Deployed on Vercel. `vercel.json` serves the static build in `dist/`, and server functions live in `api/`.

## Kiro MCP

`.kiro/settings/mcp.json` configures the `mcp-server-fetch` server, launched with `uvx` (requires [uv](https://docs.astral.sh/uv/)). It was used during development to fetch:

- Sinhala Unicode chart: https://www.unicode.org/charts/PDF/U0D80.pdf
- CLDR Sinhala data: https://raw.githubusercontent.com/unicode-org/cldr/main/common/main/si.xml
- Pandukabhaya README: https://raw.githubusercontent.com/akuruAI/Pandukabhaya/main/README.md

No keys are stored in the config.

## Attribution

FM Abhaya mapping data comes from [akuruAI/Pandukabhaya](https://github.com/akuruAI/Pandukabhaya), MIT License. A copy of the licence is in `language-packs/fm-abhaya/LICENSE`; see `language-packs/fm-abhaya/ATTRIBUTION.md`. The FM Abhaya font itself is proprietary and is not included.

## License

MIT. See `LICENSE`.
