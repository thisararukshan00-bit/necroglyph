/// <reference types="vite/client" />
import type { LanguagePack, PostProcessor } from './types';

type Mod = unknown;

// Build-time globs (empty objects when not running under Vite).
const postProcessGlobs = import.meta.glob('/language-packs/*/postProcess.ts', { eager: true }) as Record<string, Mod>;
const metadataGlobs = import.meta.glob('/language-packs/*/metadata.json', { eager: true }) as Record<string, Mod>;

function folderOf(path: string): string | undefined {
  return /\/language-packs\/([^/]+)\//.exec(path)?.[1];
}

function unwrapJson(mod: Mod): unknown {
  if (mod && typeof mod === 'object' && 'default' in mod) {
    return (mod as { default: unknown }).default;
  }
  return mod;
}

function pickPostProcess(mod: Mod): PostProcessor | undefined {
  if (!mod || typeof mod !== 'object') return undefined;
  const m = mod as Record<string, unknown>;
  if (typeof m.postProcess === 'function') return m.postProcess as PostProcessor;
  if (typeof m.default === 'function') return m.default as PostProcessor;
  return undefined;
}

function buildTable(): Map<string, PostProcessor> {
  const encodingByFolder = new Map<string, string>();
  for (const [path, mod] of Object.entries(metadataGlobs)) {
    const folder = folderOf(path);
    const meta = unwrapJson(mod);
    if (folder && meta && typeof meta === 'object') {
      const name = (meta as Record<string, unknown>).encodingName;
      if (typeof name === 'string' && name.length > 0) encodingByFolder.set(folder, name);
    }
  }
  const table = new Map<string, PostProcessor>();
  for (const [path, mod] of Object.entries(postProcessGlobs)) {
    const folder = folderOf(path);
    const name = folder ? encodingByFolder.get(folder) : undefined;
    const fn = pickPostProcess(mod);
    if (name && fn) table.set(name, fn);
  }
  return table;
}

const table = buildTable();

/** The post-processor shipped in a pack folder, keyed by encodingName. */
export function getPackPostProcess(encodingName: string): PostProcessor | undefined {
  return table.get(encodingName);
}

// The converter caches compiled matchers per pack OBJECT, so the derived pack
// must be the same object on every call or the cache would be defeated.
const derived = new WeakMap<LanguagePack, LanguagePack>();

/**
 * Returns a pack whose `postProcess` is the pack folder's own post-processor.
 * Returns `pack` itself when the folder ships none. The input is never mutated.
 */
export function withPackPostProcess(pack: LanguagePack): LanguagePack {
  const postProcess = getPackPostProcess(pack.encodingName);
  if (!postProcess) return pack;
  let result = derived.get(pack);
  if (!result) {
    result = { ...pack, postProcess };
    derived.set(pack, result);
  }
  return result;
}
