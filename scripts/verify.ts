/**
 * verify.ts: CLI entry point for `npm run verify` (Req 4.13, 10.4, 10.5).
 *
 * Discovers every language pack folder, requires at least one
 * `tests/*.test.ts` per pack, runs Vitest once over all those files and
 * exits 0 only if every pack has tests and Vitest passes.
 *
 * Per-pack attribution of Vitest failures is not required: on failure we
 * list the packs that were run. A test file that cannot be parsed makes
 * Vitest exit non-zero, which is covered by the same failure path (Req 10.5).
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packsDir = join(root, 'language-packs');

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

if (!existsSync(packsDir)) {
  fail('[verify] language-packs/ directory not found');
}

const packs = readdirSync(packsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

if (packs.length === 0) {
  fail('[verify] no language packs found in language-packs/');
}

let ok = true;
const testFiles: string[] = [];
const packsWithTests: string[] = [];

for (const pack of packs) {
  const testsDir = join(packsDir, pack, 'tests');
  const files = existsSync(testsDir)
    ? readdirSync(testsDir, { withFileTypes: true })
        .filter((d) => d.isFile() && d.name.endsWith('.test.ts'))
        .map((d) => `language-packs/${pack}/tests/${d.name}`)
        .sort()
    : [];
  if (files.length === 0) {
    process.stderr.write(
      `[verify] ${pack}: no test file found (expected language-packs/${pack}/tests/*.test.ts)\n`,
    );
    ok = false;
    continue;
  }
  packsWithTests.push(pack);
  testFiles.push(...files);
}

if (testFiles.length > 0) {
  const result = spawnSync('npx', ['vitest', 'run', ...testFiles], {
    cwd: root,
    stdio: 'inherit',
    shell: true,
  });
  if (result.status !== 0) {
    process.stderr.write(
      `[verify] vitest reported failures in language pack tests\n` +
        `[verify] packs run: ${packsWithTests.join(', ')}\n`,
    );
    ok = false;
  }
}

process.stdout.write(
  `[verify] packs: ${packs.length}, with tests: ${packsWithTests.length}, result: ${ok ? 'PASS' : 'FAIL'}\n`,
);
process.exit(ok ? 0 : 1);
