import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { palette, contrastRatio } from './palette';

const css = readFileSync(resolve(__dirname, 'theme.css'), 'utf8');

describe('WCAG 2.1 AA contrast (Req 7.7)', () => {
  const textPairs: Array<[string, string, string]> = [
    ['text', 'text', 'bg'],
    ['text', 'text', 'surface'],
    ['textMuted', 'textMuted', 'bg'],
    ['textMuted', 'textMuted', 'surface'],
    ['accentOrange', 'accentOrange', 'bg'],
    ['accentBone', 'accentBone', 'bg'],
    ['error', 'error', 'bg'],
    ['success', 'success', 'bg'],
    ['warning', 'warning', 'bg'],
    ['button text pair: bg text on accentOrange fill', 'bg', 'accentOrange'],
  ];

  it.each(textPairs)('%s >= 4.5:1', (_name, fg, bg) => {
    const ratio = contrastRatio(
      palette[fg as keyof typeof palette],
      palette[bg as keyof typeof palette],
    );
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('focus vs bg >= 3:1 (non-text)', () => {
    const ratio = contrastRatio(palette.focus, palette.bg);
    expect(ratio).toBeGreaterThanOrEqual(3);
  });

  it('input border (accentBone) vs bg >= 3:1 (non-text)', () => {
    expect(contrastRatio(palette.accentBone, palette.bg)).toBeGreaterThanOrEqual(3);
  });

  it('input border (accentBone) vs surface fill >= 3:1 (non-text)', () => {
    expect(contrastRatio(palette.accentBone, palette.surface)).toBeGreaterThanOrEqual(3);
  });
});

describe('theme.css sync with palette.ts', () => {
  const map: Record<string, keyof typeof palette> = {
    '--color-bg': 'bg',
    '--color-surface': 'surface',
    '--color-text': 'text',
    '--color-text-muted': 'textMuted',
    '--color-accent-orange': 'accentOrange',
    '--color-accent-purple': 'accentPurple',
    '--color-accent-bone': 'accentBone',
    '--color-focus': 'focus',
    '--color-error': 'error',
    '--color-success': 'success',
    '--color-warning': 'warning',
  };

  it.each(Object.entries(map))('%s matches palette', (variable, key) => {
    const m = css.match(new RegExp(`${variable}\\s*:\\s*(#[0-9a-fA-F]{6})\\s*;`));
    expect(m).not.toBeNull();
    expect(m![1].toLowerCase()).toBe(palette[key].toLowerCase());
  });
});

describe('theme.css content', () => {
  it('has reduced-motion media query and mono font variable', () => {
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('--font-mono');
  });
});

describe('contrastRatio', () => {
  it('black/white = 21', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
  it('same colour = 1', () => {
    expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 5);
  });
});
