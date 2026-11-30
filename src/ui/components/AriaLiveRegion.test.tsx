import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { AriaLiveRegion, useAnnouncer } from './AriaLiveRegion';

function Harness() {
  const { polite, assertive, announce, clear } = useAnnouncer();
  return (
    <>
      <button onClick={() => announce('x')}>p</button>
      <button onClick={() => announce('err', 'assertive')}>a</button>
      <button onClick={clear}>c</button>
      <AriaLiveRegion polite={polite} assertive={assertive} />
    </>
  );
}

const tick = () => act(() => void vi.advanceTimersByTime(100));

afterEach(() => vi.useRealTimers());

describe('AriaLiveRegion', () => {
  it('renders both regions with correct attributes and not display:none', () => {
    render(<Harness />);
    const p = screen.getByRole('status');
    const a = screen.getByRole('alert');
    expect(p).toHaveAttribute('aria-live', 'polite');
    expect(p).toHaveAttribute('aria-atomic', 'true');
    expect(a).toHaveAttribute('aria-live', 'assertive');
    expect(a).toHaveAttribute('aria-atomic', 'true');
    for (const el of [p, a]) {
      expect(el.style.display).not.toBe('none');
      expect(el.style.visibility).not.toBe('hidden');
    }
  });

  it('announces polite and assertive messages in the right region', () => {
    vi.useFakeTimers();
    render(<Harness />);
    fireEvent.click(screen.getByText('p'));
    tick();
    expect(screen.getByRole('status')).toHaveTextContent('x');
    fireEvent.click(screen.getByText('a'));
    tick();
    expect(screen.getByRole('alert')).toHaveTextContent('err');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('re-announces the same message after clearing', () => {
    vi.useFakeTimers();
    render(<Harness />);
    fireEvent.click(screen.getByText('p'));
    tick();
    fireEvent.click(screen.getByText('p'));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    tick();
    expect(screen.getByRole('status')).toHaveTextContent('x');
  });

  it('clear() empties both regions', () => {
    vi.useFakeTimers();
    render(<Harness />);
    fireEvent.click(screen.getByText('p'));
    tick();
    fireEvent.click(screen.getByText('a'));
    tick();
    fireEvent.click(screen.getByText('c'));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });
});
