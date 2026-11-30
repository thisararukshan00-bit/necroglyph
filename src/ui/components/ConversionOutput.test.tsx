import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, cleanup } from '@testing-library/react';
import { ConversionOutput } from './ConversionOutput';
import { strings } from '../../i18n/en';
import type { ConversionResult, LanguagePack } from '../../languagePacks/types';

const pack = { expectedUnicodeBlocks: [{ start: 0x0d80, end: 0x0dff }] } as unknown as LanguagePack;

function res(output: string, unmatched = 0, charCount = output.length): ConversionResult {
  return { unicodeOutput: output, charCount, unmatchedCount: unmatched, unmatchedGlyphs: [] };
}

function stubMotion(reduced: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reduced,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  }));
}

const outputArea = () => screen.getByRole('region', { name: strings.aria.outputArea });

beforeEach(() => {
  stubMotion(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ConversionOutput', () => {
  it('shows the empty state without a result', () => {
    render(<ConversionOutput result={null} input="" pack={null} />);
    expect(screen.getByText(strings.conversion.emptyOutput)).toBeInTheDocument();
  });

  it('shows full text immediately under reduced motion and announces once', () => {
    const onAnnounce = vi.fn();
    render(<ConversionOutput result={res('hello world')} input="x" pack={null} onAnnounce={onAnnounce} />);
    expect(outputArea()).toHaveTextContent('hello world');
    expect(outputArea()).toHaveAttribute('aria-busy', 'false');
    expect(onAnnounce).toHaveBeenCalledTimes(1);
    expect(onAnnounce).toHaveBeenCalledWith(strings.announce.conversionComplete('11', '0'), 'polite');
  });

  it('reveals progressively, toggles aria-busy and completes within 3000 ms', () => {
    stubMotion(false);
    vi.useFakeTimers();
    const onAnnounce = vi.fn();
    const out = 'ab'.repeat(500);
    render(<ConversionOutput result={res(out)} input="x" pack={null} onAnnounce={onAnnounce} />);
    expect(outputArea()).toHaveAttribute('aria-busy', 'true');
    const first = outputArea().textContent!.length;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(out.length);
    expect(outputArea().querySelector('.char-reveal')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(outputArea().textContent!.length).toBeGreaterThan(first);
    expect(onAnnounce).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2800);
    });
    expect(outputArea().textContent).toBe(out);
    expect(outputArea()).toHaveAttribute('aria-busy', 'false');
    expect(onAnnounce).toHaveBeenCalledTimes(1);
    expect(onAnnounce).toHaveBeenCalledWith(strings.announce.conversionComplete('1,000', '0'), 'polite');
  });

  it('never splits a surrogate pair during the reveal', () => {
    stubMotion(false);
    vi.useFakeTimers();
    const out = '\u{1F480}'.repeat(300);
    render(<ConversionOutput result={res(out)} input="x" pack={null} />);
    for (let i = 0; i < 160; i++) {
      expect(outputArea().textContent!).toMatch(/^(?:\u{1F480})*$/u);
      act(() => {
        vi.advanceTimersByTime(20);
      });
    }
    expect(outputArea().textContent).toBe(out);
  });

  it('shows counts using converted = charCount - unmatched with formatted numbers', () => {
    render(<ConversionOutput result={res('abc', 2, 1500)} input="x" pack={null} />);
    expect(screen.getByText('1,498 characters converted, 2 left unchanged.')).toBeInTheDocument();
  });

  it('shows success with zero unmatched', () => {
    render(<ConversionOutput result={res('abc')} input="x" pack={null} />);
    expect(screen.getByText(strings.conversion.success)).toBeInTheDocument();
  });

  it('shows the warning and a report toggle that renders the report', () => {
    const renderReport = vi.fn(() => <div>REPORT</div>);
    render(<ConversionOutput result={res('abc', 3, 10)} input="x" pack={null} renderReport={renderReport} />);
    expect(screen.getByText(strings.conversion.unmatchedWarning('3'))).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: strings.aria.reportToggle });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent(strings.buttons.showReport);
    expect(screen.queryByText('REPORT')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveTextContent(strings.buttons.hideReport);
    expect(screen.getByText('REPORT')).toBeInTheDocument();
    expect(renderReport).toHaveBeenCalled();
  });

  it('shows alreadyUnicode instead of the warning', () => {
    const s = 'ලංකා';
    render(<ConversionOutput result={res(s, 2, 4)} input={s} pack={pack} />);
    expect(screen.getByText(strings.conversion.alreadyUnicode)).toBeInTheDocument();
    expect(screen.queryByText(strings.conversion.unmatchedWarning('2'))).toBeNull();
    expect(screen.queryByText(strings.conversion.success)).toBeNull();
  });

  it('copies the full output and shows a success message', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<ConversionOutput result={res('copy me')} input="x" pack={null} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: strings.aria.copyButton }));
    });
    expect(writeText).toHaveBeenCalledWith('copy me');
    expect(screen.getByRole('status')).toHaveTextContent(strings.clipboard.copied);
  });

  it('shows a failure message and does not announce assertively when copy fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const onAnnounce = vi.fn();
    render(<ConversionOutput result={res('x')} input="x" pack={null} onAnnounce={onAnnounce} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: strings.aria.copyButton }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent(strings.clipboard.copyFailed);
    expect(onAnnounce).not.toHaveBeenCalledWith(expect.anything(), 'assertive');
    for (const call of onAnnounce.mock.calls) {
      expect(String(call[0])).not.toContain(strings.clipboard.copyFailed);
    }
  });

  it('shows the failure message when navigator.clipboard is missing', async () => {
    vi.stubGlobal('navigator', { userAgent: 'test' });
    render(<ConversionOutput result={res('x')} input="x" pack={null} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: strings.aria.copyButton }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent(strings.clipboard.copyFailed);
  });

  it('downloads a text/plain blob with the right file name and revokes the URL', () => {
    const create = vi.fn(() => 'blob:fake');
    const revoke = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: create, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revoke, configurable: true, writable: true });
    let downloadName = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadName = this.download;
    });
    render(<ConversionOutput result={res('data')} input="x" pack={null} sourceFileName="doc.docx" />);
    fireEvent.click(screen.getByRole('button', { name: strings.aria.downloadButton }));
    expect(create).toHaveBeenCalledTimes(1);
    const blob = (create.mock.calls[0] as unknown as [Blob])[0];
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('text/plain;charset=utf-8');
    expect(downloadName).toBe('doc.txt');
    expect(revoke).toHaveBeenCalledWith('blob:fake');
  });

  it('shows a serialisation error for a lone surrogate without an assertive announcement', () => {
    const create = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: create, configurable: true, writable: true });
    const onAnnounce = vi.fn();
    render(<ConversionOutput result={res('a\uD800')} input="x" pack={null} onAnnounce={onAnnounce} />);
    fireEvent.click(screen.getByRole('button', { name: strings.aria.downloadButton }));
    expect(screen.getByRole('alert')).toHaveTextContent(strings.conversion.serialisationError);
    expect(create).not.toHaveBeenCalled();
    expect(onAnnounce).not.toHaveBeenCalledWith(expect.anything(), 'assertive');
  });
});
