/**
 * Necroglyph colour palette. Source of truth for the contrast test.
 * Keep in sync with the custom properties in theme.css.
 */
export const palette = Object.freeze({
  bg: '#0d0814',
  surface: '#1a1024',
  text: '#f1ead8',
  textMuted: '#b8aec4',
  accentOrange: '#ff8c1a',
  accentPurple: '#4b1d6e',
  accentBone: '#e8dcc0',
  focus: '#ffb347',
  error: '#ff6b6b',
  success: '#7ddf8a',
  warning: '#ffd166',
});

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.1 contrast ratio between two #rrggbb colours (1 to 21). */
export function contrastRatio(hexA: string, hexB: string): number {
  const a = luminance(hexA);
  const b = luminance(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
