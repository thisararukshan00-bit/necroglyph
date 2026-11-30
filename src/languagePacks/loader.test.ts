import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildRegistryFromRaw, parseVersion, type RawPackInput } from './loader';

function meta(over: Record<string, unknown> = {}) {
  return {
    encodingName: 'enc',
    displayName: 'Encoding',
    language: 'Sinhala',
    script: 'Sinhala',
    verificationStatus: 'verified',
    version: '1.0.0',
    sourceReference: 'src',
    ...over,
  };
}

function mappings(rules: Record<string, string> = { a: 'අ' }, singles = {}, combos = {}) {
  return { mappings: { rules, singles, combos } };
}

function manyRules(n: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < n; i++) out[`k${i}`] = `v${i}`;
  return out;
}

function input(partial: Partial<RawPackInput> = {}): RawPackInput {
  return { rules: {}, metadata: {}, signature: {}, golden: {}, ...partial };
}

describe('buildRegistryFromRaw', () => {
  let errSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads a valid pack correctly', () => {
    const reg = buildRegistryFromRaw(
      input({ rules: { p: mappings({ a: 'x' }, { b: 'y' }, { cd: 'z' }) }, metadata: { p: meta({ version: '1.2.3' }) } }),
    );
    expect(reg.getAll()).toHaveLength(1);
    const p = reg.getByName('enc')!;
    expect(p.displayName).toBe('Encoding');
    expect(p.verificationStatus).toBe('verified');
    expect(p.version).toEqual({ major: 1, minor: 2, patch: 3 });
    expect(p.mappings.rules).toEqual([{ legacy: 'a', unicode: 'x' }]);
    expect(p.mappings.singles).toEqual([{ legacy: 'b', unicode: 'y' }]);
    expect(p.mappings.combos).toEqual([{ legacy: 'cd', unicode: 'z' }]);
    expect(errSpy).not.toHaveBeenCalled();
  });

  it('skips a pack with missing rules and logs an error', () => {
    const reg = buildRegistryFromRaw(input({ metadata: { p: meta() } }));
    expect(reg.getAll()).toHaveLength(0);
    expect(errSpy).toHaveBeenCalled();
  });

  it('skips a pack with missing metadata and logs an error', () => {
    const reg = buildRegistryFromRaw(input({ rules: { p: mappings() } }));
    expect(reg.getAll()).toHaveLength(0);
    expect(errSpy).toHaveBeenCalled();
  });

  it('skips a pack with invalid verificationStatus', () => {
    const reg = buildRegistryFromRaw(
      input({ rules: { p: mappings() }, metadata: { p: meta({ verificationStatus: 'trusted' }) } }),
    );
    expect(reg.getAll()).toHaveLength(0);
    expect(errSpy).toHaveBeenCalled();
  });

  it('accepts beta verificationStatus', () => {
    const reg = buildRegistryFromRaw(
      input({ rules: { p: mappings() }, metadata: { p: meta({ verificationStatus: 'beta' }) } }),
    );
    expect(reg.getByName('enc')?.verificationStatus).toBe('beta');
  });

  it('keeps the highest version for duplicate encoding names and warns', () => {
    const reg = buildRegistryFromRaw(
      input({
        rules: { a: mappings({ a: 'old' }), b: mappings({ a: 'new' }), c: mappings({ a: 'mid' }) },
        metadata: {
          a: meta({ version: '1.0.0' }),
          b: meta({ version: '2.0.0' }),
          c: meta({ version: '1.5.0' }),
        },
      }),
    );
    expect(reg.getAll()).toHaveLength(1);
    expect(reg.getByName('enc')!.version).toEqual({ major: 2, minor: 0, patch: 0 });
    expect(reg.getByName('enc')!.mappings.rules[0].unicode).toBe('new');
    expect(warnSpy).toHaveBeenCalled();
  });

  it('keeps only one pack when duplicate versions are equal', () => {
    const reg = buildRegistryFromRaw(
      input({
        rules: { a: mappings(), b: mappings() },
        metadata: { a: meta(), b: meta() },
      }),
    );
    expect(reg.getAll()).toHaveLength(1);
    expect(warnSpy).toHaveBeenCalled();
  });

  describe('rule count bounds (1-4096)', () => {
    const load = (n: number) =>
      buildRegistryFromRaw(input({ rules: { p: mappings(manyRules(n)) }, metadata: { p: meta() } }));

    it('skips 0 rules', () => {
      expect(load(0).getAll()).toHaveLength(0);
      expect(errSpy).toHaveBeenCalled();
    });
    it('accepts 4096 rules', () => {
      expect(load(4096).getAll()).toHaveLength(1);
    });
    it('skips 4097 rules', () => {
      expect(load(4097).getAll()).toHaveLength(0);
      expect(errSpy).toHaveBeenCalled();
    });
    it('counts rules + singles + combos together', () => {
      const reg = buildRegistryFromRaw(
        input({
          rules: { p: mappings(manyRules(2000), manyRules(2000), manyRules(97)) },
          metadata: { p: meta() },
        }),
      );
      expect(reg.getAll()).toHaveLength(0);
    });
  });

  it('normalises array-form rules identically to object-form', () => {
    const obj = buildRegistryFromRaw(
      input({ rules: { p: mappings({ a: 'x', b: 'y' }) }, metadata: { p: meta() } }),
    );
    const arr = buildRegistryFromRaw(
      input({
        rules: {
          p: {
            mappings: {
              rules: [
                { legacy: 'a', unicode: 'x' },
                { legacy: 'b', unicode: 'y' },
              ],
            },
          },
        },
        metadata: { p: meta() },
      }),
    );
    expect(arr.getByName('enc')!.mappings).toEqual(obj.getByName('enc')!.mappings);
  });

  it('loads signature and golden tests when provided', () => {
    const reg = buildRegistryFromRaw(
      input({
        rules: { p: mappings() },
        metadata: { p: meta() },
        signature: { p: { distinctiveChars: [65, 66], distinctiveBigrams: ['ab'] } },
        golden: { p: { pairs: [{ legacy: 'a', unicode: 'x' }] } },
      }),
    );
    expect(reg.getByName('enc')!.signature).toEqual({ distinctiveChars: [65, 66], distinctiveBigrams: ['ab'] });
    expect(reg.getGoldenTests('enc')).toEqual([{ legacy: 'a', unicode: 'x' }]);
  });

  it('defaults signature and golden tests to empty when absent', () => {
    const reg = buildRegistryFromRaw(input({ rules: { p: mappings() }, metadata: { p: meta() } }));
    expect(reg.getByName('enc')!.signature).toEqual({ distinctiveChars: [], distinctiveBigrams: [] });
    expect(reg.getGoldenTests('enc')).toEqual([]);
  });

  it('getByName returns undefined for unknown names', () => {
    const reg = buildRegistryFromRaw(input({ rules: { p: mappings() }, metadata: { p: meta() } }));
    expect(reg.getByName('nope')).toBeUndefined();
    expect(reg.getGoldenTests('nope')).toEqual([]);
  });
});

describe('parseVersion', () => {
  it('parses MAJOR.MINOR.PATCH', () => {
    expect(parseVersion('1.2.3')).toEqual({ major: 1, minor: 2, patch: 3 });
  });
  it('defaults missing or invalid parts to 0', () => {
    expect(parseVersion('2')).toEqual({ major: 2, minor: 0, patch: 0 });
    expect(parseVersion('x.1')).toEqual({ major: 0, minor: 1, patch: 0 });
  });
});
