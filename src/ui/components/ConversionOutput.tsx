import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { strings } from '../../i18n/en';
import type { ConversionResult, LanguagePack } from '../../languagePacks/types';
import { serialise } from '../../prettyPrinter/prettyPrinter';
import { playTypewriterClick, prefersReducedMotion, revealPlan } from '../../styles/typewriter';
import { convertedCount, downloadFileName, looksAlreadyUnicode } from '../conversionView';
import type { Politeness } from './AriaLiveRegion';

export interface ConversionOutputProps {
  result: ConversionResult | null;
  input: string;
  pack: LanguagePack | null;
  sourceFileName?: string;
  /**
   * Used only for the polite completion message. Errors are announced by their
   * visible role="alert" element, not through this callback.
   */
  onAnnounce?: (message: string, politeness?: Politeness) => void;
  renderReport?: (result: ConversionResult) => ReactNode;
}

interface RevealState {
  result: ConversionResult | null;
  shown: number; // code points revealed
  start: number; // index where the newest chunk begins
  done: boolean;
}

const fmt = (n: number): string => new Intl.NumberFormat('en').format(n);

export function ConversionOutput({
  result,
  input,
  pack,
  sourceFileName,
  onAnnounce,
  renderReport,
}: ConversionOutputProps) {
  const reportId = useId();
  const cps = useMemo(() => (result ? Array.from(result.unicodeOutput) : []), [result]);
  const [reveal, setReveal] = useState<RevealState>({ result: null, shown: 0, start: 0, done: false });
  const [reportOpen, setReportOpen] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [downloadError, setDownloadError] = useState(false);
  const announceRef = useRef(onAnnounce);
  announceRef.current = onAnnounce;

  useEffect(() => {
    setReportOpen(false);
    setCopyState('idle');
    setDownloadError(false);
    if (!result) return;

    const len = cps.length;
    const announceDone = () =>
      announceRef.current?.(
        strings.announce.conversionComplete(fmt(convertedCount(result)), fmt(result.unmatchedCount)),
        'polite',
      );

    // Sound is a no-op until audio is unlocked by a user gesture; the unlock
    // happens on the convert click (Task 17.11).
    playTypewriterClick();

    const plan = revealPlan(len);
    if (prefersReducedMotion() || plan.steps <= 1) {
      setReveal({ result, shown: len, start: len, done: true });
      announceDone();
      return;
    }

    let step = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      step++;
      const shown = Math.min(step * plan.charsPerStep, len);
      const finished = step >= plan.steps || shown >= len;
      setReveal({ result, shown, start: (step - 1) * plan.charsPerStep, done: finished });
      if (finished) {
        announceDone();
      } else {
        timer = setTimeout(tick, plan.stepMs);
      }
    };
    tick();
    return () => {
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [result, cps]);

  if (!result) {
    return <p className="conversion-empty">{strings.conversion.emptyOutput}</p>;
  }

  const view: RevealState =
    reveal.result === result ? reveal : { result, shown: 0, start: 0, done: false };
  const busy = !view.done;

  const converted = fmt(convertedCount(result));
  const unmatched = fmt(result.unmatchedCount);
  const already = pack !== null && looksAlreadyUnicode(input, result.unicodeOutput, pack);

  let body: ReactNode;
  if (view.done) {
    body = result.unicodeOutput;
  } else {
    const start = Math.min(view.start, view.shown);
    body = (
      <>
        {cps.slice(0, start).join('')}
        <span className="char-reveal">{cps.slice(start, view.shown).join('')}</span>
      </>
    );
  }

  const copy = async () => {
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(result.unicodeOutput);
      setCopyState('ok');
    } catch {
      setCopyState('fail');
    }
  };

  const download = () => {
    const s = serialise(result.unicodeOutput);
    if (!s.ok) {
      setDownloadError(true);
      return;
    }
    setDownloadError(false);
    const blob = new Blob([new Uint8Array(s.value)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadFileName(sourceFileName);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="conversion-output">
      <pre
        className="mono"
        role="region"
        tabIndex={0}
        aria-label={strings.aria.outputArea}
        aria-busy={busy ? 'true' : 'false'}
        style={{ overflow: 'auto', whiteSpace: 'pre-wrap' }}
      >
        {body}
      </pre>

      <p className="conversion-counts">{strings.conversion.counts(converted, unmatched)}</p>

      {already ? (
        <p className="conversion-status">{strings.conversion.alreadyUnicode}</p>
      ) : result.unmatchedCount === 0 ? (
        <p className="conversion-status">{strings.conversion.success}</p>
      ) : (
        <>
          <p className="conversion-status">{strings.conversion.unmatchedWarning(unmatched)}</p>
          <button
            type="button"
            aria-label={strings.aria.reportToggle}
            aria-expanded={reportOpen}
            aria-controls={reportId}
            onClick={() => setReportOpen((o) => !o)}
          >
            {reportOpen ? strings.buttons.hideReport : strings.buttons.showReport}
          </button>
          <div id={reportId} hidden={!reportOpen}>
            {reportOpen && renderReport ? renderReport(result) : null}
          </div>
        </>
      )}

      <div className="conversion-actions">
        <button type="button" aria-label={strings.aria.copyButton} onClick={copy}>
          {strings.buttons.copyToClipboard}
        </button>
        <button type="button" aria-label={strings.aria.downloadButton} onClick={download}>
          {strings.buttons.downloadTxt}
        </button>
      </div>

      {copyState === 'ok' && <p role="status">{strings.clipboard.copied}</p>}
      {copyState === 'fail' && <p role="alert">{strings.clipboard.copyFailed}</p>}
      {downloadError && <p role="alert">{strings.conversion.serialisationError}</p>}
    </div>
  );
}
