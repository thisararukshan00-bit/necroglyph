// Kiro tooling checks. Requirements 11.1, 11.2, 11.4.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (...p: string[]) => readFileSync(resolve(__dirname, '..', ...p), 'utf8');

function collectKeys(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const v of value) collectKeys(v, out);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      collectKeys(v, out);
    }
  }
  return out;
}

describe('verify-on-pack-save hook', () => {
  const file = JSON.parse(read('.kiro', 'hooks', 'verify-on-pack-save.json'));

  it('is a v1 file with one PostFileSave command hook', () => {
    expect(file.version).toBe('v1');
    expect(file.hooks).toHaveLength(1);
    expect(file.hooks[0].trigger).toBe('PostFileSave');
    expect(file.hooks[0].action).toEqual({ type: 'command', command: 'npm run verify' });
  });

  it('matcher matches pack paths with both separators and ignores other files', () => {
    const re = new RegExp(file.hooks[0].matcher);
    expect(re.test('language-packs/fm-abhaya/rules.json')).toBe(true);
    expect(re.test('language-packs\\fm-abhaya\\rules.json')).toBe(true);
    expect(re.test('src/ui/App.tsx')).toBe(false);
  });
});

describe('language-pack-format steering', () => {
  it('has fileMatch front matter for language-packs/**', () => {
    const text = read('.kiro', 'steering', 'language-pack-format.md').replace(/\r\n/g, '\n');
    expect(text.startsWith('---\n')).toBe(true);
    const front = text.split('\n---')[0];
    expect(front).toContain('inclusion: fileMatch');
    expect(front).toContain("fileMatchPattern: 'language-packs/**'");
  });
});

describe('MCP settings', () => {
  const mcp = JSON.parse(read('.kiro', 'settings', 'mcp.json'));

  it('configures the fetch server via uvx, enabled', () => {
    expect(mcp.mcpServers.fetch.command).toBe('uvx');
    expect(mcp.mcpServers.fetch.args).toContain('mcp-server-fetch@latest');
    expect(mcp.mcpServers.fetch.disabled).toBe(false);
  });

  it('contains no key/token/secret property names', () => {
    const bad = collectKeys(mcp).filter((k) => /key|token|secret/i.test(k));
    expect(bad).toEqual([]);
  });
});

describe('repository hygiene', () => {
  it('.gitignore does not ignore .kiro (Req 11.4)', () => {
    const active = read('.gitignore')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    expect(active.filter((l) => /^!?\/?\.kiro(\/|\*)?/.test(l) && !l.startsWith('!'))).toEqual([]);
  });

  it('README documents key setup', () => {
    expect(existsSync(resolve(__dirname, '..', 'README.md'))).toBe(true);
    const readme = read('README.md');
    expect(readme).toContain('SEANCE_API_KEY');
    expect(readme).toContain('npm run verify');
    expect(readme).toContain('akuruAI/Pandukabhaya');
  });
});
