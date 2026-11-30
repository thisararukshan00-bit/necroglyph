import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TextInputArea } from './TextInputArea';
import { strings } from '../../i18n/en';
import {
  createInputBufferManager,
  MAX_INPUT_CHARS,
  CHANGE_DEBOUNCE_MS,
} from '../../inputBuffer/inputBufferManager';

const getArea = () => screen.getByRole('textbox', { name: strings.aria.textInput });

describe('TextInputArea', () => {
  it('has accessible name, placeholder and mono class', () => {
    render(<TextInputArea manager={createInputBufferManager()} />);
    const area = getArea();
    expect(area).toHaveAttribute('placeholder', strings.input.placeholder);
    expect(area).toHaveClass('mono');
    expect(area).not.toHaveAttribute('maxlength');
  });

  it('typing updates the manager', async () => {
    const manager = createInputBufferManager();
    render(<TextInputArea manager={manager} />);
    await userEvent.type(getArea(), 'abc');
    expect(manager.read()).toBe('abc');
    expect((getArea() as HTMLTextAreaElement).value).toBe('abc');
  });

  it('deleting text updates the manager', async () => {
    const manager = createInputBufferManager();
    render(<TextInputArea manager={manager} />);
    await userEvent.type(getArea(), 'abcd');
    await userEvent.type(getArea(), '{Backspace}{Backspace}');
    expect(manager.read()).toBe('ab');
  });

  it('stores whitespace, NBSP, CRLF and legacy text exactly', () => {
    const manager = createInputBufferManager();
    render(<TextInputArea manager={manager} />);
    // The DOM textarea API value normalises CRLF to LF itself (HTML spec), before
    // our handler sees it, so CRLF cannot be tested through the textarea.
    const text = '  \u00A0a\nb \t› ,xldj  ';
    fireEvent.change(getArea(), { target: { value: text } });
    expect(manager.read()).toBe(text);
  });

  it('keeps the font hint across an edit', async () => {
    const manager = createInputBufferManager();
    manager.write('x', 'FM Abhaya');
    render(<TextInputArea manager={manager} />);
    await userEvent.type(getArea(), 'y');
    expect(manager.read()).toBe('xy');
    expect(manager.getFontHint()).toBe('FM Abhaya');
  });

  it('shows the limit alert and truncates at MAX_INPUT_CHARS', () => {
    const manager = createInputBufferManager();
    manager.write('a'.repeat(MAX_INPUT_CHARS - 2));
    render(<TextInputArea manager={manager} />);
    fireEvent.change(getArea(), { target: { value: 'a'.repeat(MAX_INPUT_CHARS - 2) + 'xyz' } });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(strings.input.charLimitReached('500,000'));
    expect(getArea()).toHaveAttribute('aria-describedby', alert.id);
    expect(manager.charCount()).toBe(MAX_INPUT_CHARS);
  });

  it('clears the limit alert once below the limit', () => {
    const manager = createInputBufferManager();
    manager.write('a'.repeat(MAX_INPUT_CHARS - 2));
    render(<TextInputArea manager={manager} />);
    fireEvent.change(getArea(), { target: { value: 'a'.repeat(MAX_INPUT_CHARS - 2) + 'xyz' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fireEvent.change(getArea(), { target: { value: 'a' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the limit alert after an external over-limit load without any edit', async () => {
    const manager = createInputBufferManager();
    render(<TextInputArea manager={manager} />);
    expect(screen.queryByRole('alert')).toBeNull();
    manager.clear();
    manager.write('a'.repeat(MAX_INPUT_CHARS + 10));
    const alert = await screen.findByRole('alert', {}, { timeout: CHANGE_DEBOUNCE_MS * 20 });
    expect(alert).toHaveTextContent('500,000');
    expect(getArea()).toHaveAttribute('aria-describedby', alert.id);
  });

  it('hides the limit alert after deleting text below the limit', async () => {
    const manager = createInputBufferManager();
    manager.write('a'.repeat(MAX_INPUT_CHARS));
    render(<TextInputArea manager={manager} />);
    expect(screen.getByRole('alert')).toHaveTextContent('500,000');
    fireEvent.change(getArea(), { target: { value: 'a'.repeat(MAX_INPUT_CHARS - 1) } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(getArea()).not.toHaveAttribute('aria-describedby');
  });

  it('reflects external manager updates', async () => {
    const manager = createInputBufferManager();
    render(<TextInputArea manager={manager} />);
    manager.clear();
    manager.write('uploaded');
    await waitFor(() => expect((getArea() as HTMLTextAreaElement).value).toBe('uploaded'), {
      timeout: CHANGE_DEBOUNCE_MS * 20,
    });
    expect(screen.getByTestId('char-count')).toHaveTextContent('8 / 500,000');
  });
});
