import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileUploadZone } from './FileUploadZone';
import { createInputBufferManager, MAX_INPUT_CHARS } from '../../inputBuffer/inputBufferManager';
import { strings } from '../../i18n/en';

const bigTxt = (): File => new File([new Uint8Array(1234).fill(0x41)], 'big.txt');

describe('FileUploadZone', () => {
  it('exposes accessible names from strings', () => {
    render(<FileUploadZone manager={createInputBufferManager()} />);
    expect(screen.getByLabelText(strings.aria.fileUploadZone)).toBeInTheDocument();
    const btn = screen.getByRole('button', { name: strings.aria.chooseFileButton });
    expect(btn).toHaveTextContent(strings.buttons.chooseFile);
  });

  it('replaces buffer content, shows formatted count, calls onLoaded, focuses button', async () => {
    const manager = createInputBufferManager();
    manager.write('old content', 'DL-Manel');
    const onLoaded = vi.fn();
    render(<FileUploadZone manager={manager} onLoaded={onLoaded} />);
    await userEvent.upload(screen.getByTestId('file-input'), bigTxt());
    expect(await screen.findByText(strings.input.fileLoaded('big.txt', '1,234'))).toBeInTheDocument();
    expect(manager.read()).toBe('A'.repeat(1234));
    expect(manager.getFontHint()).toBeUndefined();
    expect(onLoaded).toHaveBeenCalledWith('big.txt', 1234);
    expect(screen.getByRole('button', { name: strings.aria.chooseFileButton })).toHaveFocus();
  });

  it('does not render the character-limit message itself (TextInputArea owns it)', async () => {
    const manager = createInputBufferManager();
    const onLoaded = vi.fn();
    render(<FileUploadZone manager={manager} onLoaded={onLoaded} />);
    const big = new File([new Uint8Array(MAX_INPUT_CHARS + 10).fill(0x41)], 'huge.txt');
    await userEvent.upload(screen.getByTestId('file-input'), big);
    await screen.findByRole('status');
    expect(
      screen.queryByText(strings.input.charLimitReached(new Intl.NumberFormat('en').format(MAX_INPUT_CHARS))),
    ).not.toBeInTheDocument();
    expect(onLoaded).toHaveBeenCalledWith('huge.txt', MAX_INPUT_CHARS);
  });

  it('shows an alert and leaves the manager unchanged for an invalid file', async () => {
    const manager = createInputBufferManager();
    manager.write('keep me');
    const onError = vi.fn();
    render(<FileUploadZone manager={manager} onError={onError} />);
    fireEvent.change(screen.getByTestId('file-input'), {
      target: { files: [new File(['x'], 'a.pdf')] },
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(strings.fileErrors.unsupportedType('.pdf'));
    expect(manager.read()).toBe('keep me');
    expect(onError).toHaveBeenCalledWith(strings.fileErrors.unsupportedType('.pdf'));
  });

  it('loads the first dropped file', async () => {
    const manager = createInputBufferManager();
    render(<FileUploadZone manager={manager} />);
    const zone = screen.getByLabelText(strings.aria.fileUploadZone);
    fireEvent.drop(zone, {
      dataTransfer: { files: [new File([new Uint8Array([0x80])], 'd.txt'), bigTxt()] },
    });
    await waitFor(() => expect(manager.read()).toBe('€'));
    expect(screen.getByRole('button', { name: strings.aria.chooseFileButton })).toHaveFocus();
  });
});
