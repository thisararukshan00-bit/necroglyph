import { useId } from 'react';
import { strings } from '../../i18n/en';
import type { ConversionResult } from '../../languagePacks/types';

export interface ConversionReportProps {
  result: ConversionResult;
  maxRows?: number;
}

const numberFormat = new Intl.NumberFormat('en');
const fmt = (n: number): string => numberFormat.format(n);

/**
 * Lists unmatched glyphs. The collapse toggle lives in ConversionOutput, which
 * renders this component only when the report is open; this component renders
 * the content only.
 */
export function ConversionReport({ result, maxRows = 500 }: ConversionReportProps) {
  const headingId = useId();
  const glyphs = result.unmatchedGlyphs;
  if (glyphs.length === 0) return null;

  const total = glyphs.length;
  const rows = glyphs.slice(0, maxRows);

  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId}>{strings.report.heading}</h3>
      <table>
        <thead>
          <tr>
            <th scope="col">{strings.report.columnPosition}</th>
            <th scope="col">{strings.report.columnCodePoint}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g, i) => {
            const hex = g.originalCodePoint.toString(16).toUpperCase().padStart(4, '0');
            const char = String.fromCodePoint(g.originalCodePoint);
            return (
              <tr key={`${g.position}-${i}`}>
                {/* Converter positions are 0-based; Req 5.8 wants 1-based. */}
                <td>{fmt(g.position + 1)}</td>
                <td>{strings.report.codePointValue(hex, char)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {total > rows.length && <p>{strings.report.truncated(fmt(maxRows), fmt(total))}</p>}
    </section>
  );
}
