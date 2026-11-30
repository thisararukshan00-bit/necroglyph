/// <reference types="vite/client" />
import {
  compareVersions,
  type LanguagePack,
  type PackSignature,
  type PackVersion,
  type PandukabhayaMappings,
  type RewriteRule,
  type UnicodeBlockRange,
} from './types';

export type GoldenPair = { legacy: string; unicode: string };

export interface LanguagePackRegistry {
  getAll(): LanguagePack[];
  getByName(encodingName: string): LanguagePack | undefined;
  getGoldenTests(encodingName: string): GoldenPair[];
}

export interface LanguagePackLoader {
  loadAll(): Promise<LanguagePackRegistry>;
}

const MAX_RULES = 4096;
const SINHALA_BLOCKS: UnicodeBlockRange[] = [{ start: 0x0d80, end: 0x0dff }];

type Mod = unknown;

// Build-time globs (empty objects when not running under Vite).
const fmAbhayaGlobs = import.meta.glob('/language-packs/*/fm_abhaya.json', { eager: true }) as Record<string, Mod>;
const rulesGlobs = import.meta.glob('/language-packs/*/rules.json', { eager: true }) as Record<string, Mod>;
const metadataGlobs = import.meta.glob('/language-packs/*/metadata.json', { eager: true }) as Record<string, Mod>;
const signatureGlobs = import.meta.glob('/language-packs/*/signature.json', { eager: true }) as Record<string, Mod>;
const goldenGlobs = import.meta.glob('/language-packs/*/golden-tests.json', { eager: true }) as Record<string, Mod>;

function unwrap(mod: Mod): unknown {
  if (mod && typeof mod === 'object' && 'default' in mod) {
    return (mod as { default: unknown }).default;
  }
  return mod;
}

function folderOf(path: string): string {
  const m = /\/language-packs\/([^/]+)\//.exec(path);
  return m ? m[1] : path;
}

function byFolder(globs: Record<string, Mod>): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [path, mod] of Object.entries(globs)) out.set(folderOf(path), unwrap(mod));
  return out;
}

export function parseVersion(raw: string): PackVersion {
  const parts = raw.split('.').map(Number);
  const n = (v: number | undefined) => (v === undefined || Number.isNaN(v) ? 0 : v);
  return { major: n(parts[0]), minor: n(parts[1]), patch: n(parts[2]) };
}

/** Normalise object-map or array form into RewriteRule[]. Returns null if invalid. */
function normaliseRules(raw: unknown): RewriteRule[] | null {
  if (raw === undefined || raw === null) return [];
  if (Array.isArray(raw)) {
    const out: RewriteRule[] = [];
    for (const e of raw) {
      if (!e || typeof e !== 'object') return null;
      const { legacy, unicode } = e as Record<string, unknown>;
      if (typeof legacy !== 'string' || typeof unicode !== 'string') return null;
      out.push({ legacy, unicode });
    }
    return out;
  }
  if (typeof raw === 'object') {
    const out: RewriteRule[] = [];
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v !== 'string') return null;
      out.push({ legacy: k, unicode: v });
    }
    return out;
  }
  return null;
}

function normaliseMappings(raw: unknown): PandukabhayaMappings | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const src = (root.mappings && typeof root.mappings === 'object' ? root.mappings : root) as Record<string, unknown>;
  const rules = normaliseRules(src.rules);
  const singles = normaliseRules(src.singles);
  const combos = normaliseRules(src.combos);
  if (!rules || !singles || !combos) return null;
  return { rules, singles, combos };
}

function normaliseSignature(raw: unknown): PackSignature {
  const empty: PackSignature = { distinctiveChars: [], distinctiveBigrams: [] };
  if (!raw || typeof raw !== 'object') return empty;
  const r = raw as Record<string, unknown>;
  return {
    distinctiveChars: Array.isArray(r.distinctiveChars)
      ? r.distinctiveChars.filter((x): x is number => typeof x === 'number')
      : [],
    distinctiveBigrams: Array.isArray(r.distinctiveBigrams)
      ? r.distinctiveBigrams.filter((x): x is string => typeof x === 'string')
      : [],
  };
}

function normaliseGolden(raw: unknown): GoldenPair[] {
  if (!raw || typeof raw !== 'object') return [];
  const pairs = (raw as Record<string, unknown>).pairs;
  if (!Array.isArray(pairs)) return [];
  return pairs.filter(
    (p): p is GoldenPair =>
      !!p && typeof p.legacy === 'string' && typeof p.unicode === 'string',
  );
}

function nonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

export function createRegistryFromPacks(
  packs: LanguagePack[],
  goldenTests: Map<string, GoldenPair[]> = new Map(),
): LanguagePackRegistry {
  const list = [...packs];
  return {
    getAll: () => [...list],
    getByName: (name) => list.find((p) => p.encodingName === name),
    getGoldenTests: (name) => goldenTests.get(name) ?? [],
  };
}

export interface RawPackInput {
  rules: Record<string, unknown>;
  metadata: Record<string, unknown>;
  signature: Record<string, unknown>;
  golden: Record<string, unknown>;
}

function buildRegistry(): LanguagePackRegistry {
  const rulesByFolder = byFolder(rulesGlobs);
  // fm_abhaya.json takes precedence over rules.json for the same folder
  for (const [folder, data] of byFolder(fmAbhayaGlobs)) rulesByFolder.set(folder, data);
  return buildRegistryFromRaw({
    rules: Object.fromEntries(rulesByFolder),
    metadata: Object.fromEntries(byFolder(metadataGlobs)),
    signature: Object.fromEntries(byFolder(signatureGlobs)),
    golden: Object.fromEntries(byFolder(goldenGlobs)),
  });
}

export function buildRegistryFromRaw(input: RawPackInput): LanguagePackRegistry {
  const rulesByFolder = new Map(Object.entries(input.rules));
  const metaByFolder = new Map(Object.entries(input.metadata));
  const sigByFolder = new Map(Object.entries(input.signature));
  const goldenByFolder = new Map(Object.entries(input.golden));

  const folders = new Set<string>([
    ...rulesByFolder.keys(),
    ...metaByFolder.keys(),
  ]);

  const accepted = new Map<string, { pack: LanguagePack; golden: GoldenPair[]; folder: string }>();

  for (const folder of [...folders].sort()) {
    const rawRules = rulesByFolder.get(folder);
    const rawMeta = metaByFolder.get(folder);
    if (rawRules === undefined) {
      console.error(`[language-packs] ${folder}: missing rules file; pack skipped`);
      continue;
    }
    if (rawMeta === undefined || !rawMeta || typeof rawMeta !== 'object') {
      console.error(`[language-packs] ${folder}: missing metadata.json; pack skipped`);
      continue;
    }
    const meta = rawMeta as Record<string, unknown>;
    if (meta.verificationStatus !== 'verified' && meta.verificationStatus !== 'beta') {
      console.error(
        `[language-packs] ${folder}: invalid verificationStatus ${JSON.stringify(meta.verificationStatus)}; pack skipped`,
      );
      continue;
    }
    if (
      !nonEmptyString(meta.encodingName) ||
      meta.encodingName.length > 64 ||
      !nonEmptyString(meta.displayName) ||
      !nonEmptyString(meta.language) ||
      !nonEmptyString(meta.script) ||
      typeof meta.version !== 'string'
    ) {
      console.error(`[language-packs] ${folder}: invalid metadata fields; pack skipped`);
      continue;
    }
    const mappings = normaliseMappings(rawRules);
    if (!mappings) {
      console.error(`[language-packs] ${folder}: malformed mapping data; pack skipped`);
      continue;
    }
    const total = mappings.rules.length + mappings.singles.length + mappings.combos.length;
    if (total < 1 || total > MAX_RULES) {
      console.error(
        `[language-packs] ${folder}: rule count ${total} outside 1-${MAX_RULES}; pack skipped`,
      );
      continue;
    }

    const pack: LanguagePack = {
      encodingName: meta.encodingName,
      displayName: meta.displayName,
      language: meta.language,
      script: meta.script,
      verificationStatus: meta.verificationStatus,
      version: parseVersion(meta.version),
      sourceReference: typeof meta.sourceReference === 'string' ? meta.sourceReference : '',
      mappings,
      postProcess: (s) => s,
      signature: normaliseSignature(sigByFolder.get(folder)),
      expectedUnicodeBlocks: SINHALA_BLOCKS.map((b) => ({ ...b })),
    };
    const golden = normaliseGolden(goldenByFolder.get(folder));

    const existing = accepted.get(pack.encodingName);
    if (!existing) {
      accepted.set(pack.encodingName, { pack, golden, folder });
    } else if (compareVersions(pack.version, existing.pack.version) > 0) {
      console.warn(
        `[language-packs] duplicate encoding "${pack.encodingName}": skipping ${existing.folder} in favour of newer ${folder}`,
      );
      accepted.set(pack.encodingName, { pack, golden, folder });
    } else {
      console.warn(
        `[language-packs] duplicate encoding "${pack.encodingName}": skipping ${folder} (not newer than ${existing.folder})`,
      );
    }
  }

  const golden = new Map<string, GoldenPair[]>();
  const packs: LanguagePack[] = [];
  for (const { pack, golden: g } of accepted.values()) {
    packs.push(pack);
    golden.set(pack.encodingName, g);
  }
  return createRegistryFromPacks(packs, golden);
}

export function createLoader(): LanguagePackLoader {
  return {
    loadAll: async () => buildRegistry(),
  };
}
