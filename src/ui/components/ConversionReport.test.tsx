import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { strings } from '../../i18n/en';
import type { ConversionResult, UnmatchedGlyph } from '../../languagePacks/types';
import { ConversionReport } from './ConversionReport';

function makeResult(glyphs: UnmatchedGlyph[]): ConversionResult {
  return {
    unicodeOutput: '',
    charCount: 100000,
    unmatchedCount: glyphs.length,
    unmatchedGlyphs: glyphs,
  };
}

describe('ConversionReport', () => {
  it('shows 1-based positions', () => {
    render(
      <ConversionReport
        result={makeResult([
          { position: 0, originalCodePoint: 0xe9 },
          { position: 41, originalCodePoint: 0xe9 },
        ])}
      />,
    );
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('formats code points as hex with the character', () => {
    render(
      <ConversionReport
        result={makeResult([
          { position: 0, originalCodePoint: 0xe9 },
          { position: 1, originalCodePoint: 0x1f600 },
        ])}
      />,
    );
    expect(screen.getByText('U+00E9 (é)')).toBeInTheDocument();
    expect(screen.getByText('U+1F600 (😀)')).toBeInTheDocument();
  });

  it('formats large positions with thousands separators', () => {
    render(<ConversionReport result={makeResult([{ position: 12344, originalCodePoint: 0x41 }])} />);
    expect(screen.getByText('12,345')).toBeInTheDocument();
  });

  it('limits rows to maxRows and shows the truncation text', () => {
    const glyphs = Array.from({ length: 600 }, (_, i) => ({ position: i, originalCodePoint: 0x41 }));
    render(<ConversionReport result={makeResult(glyphs)} />);
    // 500 data rows + 1 header row
    expect(screen.getAllByRole('row')).toHaveLength(501);
    expect(screen.getByText('Showing the first 500 of 600 unmatched glyphs.')).toBeInTheDocument();
  });

  it('renders nothing when there are no unmatched glyphs', () => {
    const { container } = render(<ConversionReport result={makeResult([])} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('uses heading and column headers from strings', () => {
    render(<ConversionReport result={makeResult([{ position: 0, originalCodePoint: 0x41 }])} />);
    expect(screen.getByRole('heading', { name: strings.report.heading })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: strings.report.columnPosition })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: strings.report.columnCodePoint })).toBeInTheDocument();
  });
});
