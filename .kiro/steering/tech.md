# Tech decisions

- TypeScript + Vite, static web app deployable to a public URL

- Language packs: one folder per language with mapping data and tests

- Tests: Vitest + fast-check (property-based tests)

- No API keys in the repo, ever. AI calls go through a small server function using env vars.

- Open source: MIT license. Never add .kiro to .gitignore.
