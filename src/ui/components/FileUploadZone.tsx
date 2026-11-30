import { useEffect, useRef } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { strings } from '../../i18n/en';
import type { InputBufferManager } from '../../inputBuffer/inputBufferManager';
import { useFileUpload } from '../hooks/useFileUpload';

export interface FileUploadZoneProps {
  manager: InputBufferManager;
  onLoaded?: (fileName: string, charCount: number) => void;
  onError?: (message: string) => void;
}

const fmt = (n: number): string => new Intl.NumberFormat('en').format(n);

export function FileUploadZone({ manager, onLoaded, onError }: FileUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { loaded, error, handleFile } = useFileUpload(manager, { onLoaded, onError });

  const focusButton = (): void => buttonRef.current?.focus();

  // React's typings lack onCancel for <input>, so listen to the native event (Req 8.4).
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.addEventListener('cancel', focusButton);
    return () => input.removeEventListener('cancel', focusButton);
  }, []);

  // onLoaded/onError fire from the hook once handleFile settles (non-stale only).
  async function process(file: File): Promise<void> {
    await handleFile(file);
  }

  function onChange(e: ChangeEvent<HTMLInputElement>): void {
    // Only the first file is used when several are selected.
    const file = e.target.files?.[0];
    e.target.value = '';
    focusButton();
    if (file) void process(file).then(focusButton);
  }

  function onDragOver(e: DragEvent<HTMLDivElement>): void {
    e.preventDefault();
  }

  function onDrop(e: DragEvent<HTMLDivElement>): void {
    e.preventDefault();
    // Only the first dropped file is used.
    const file = e.dataTransfer?.files?.[0];
    focusButton();
    if (file) void process(file).then(focusButton);
  }

  return (
    <div
      className="file-upload-zone"
      aria-label={strings.aria.fileUploadZone}
      role="group"
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <button
        type="button"
        ref={buttonRef}
        aria-label={strings.aria.chooseFileButton}
        onClick={() => inputRef.current?.click()}
      >
        {strings.buttons.chooseFile}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".txt,.docx"
        hidden
        tabIndex={-1}
        data-testid="file-input"
        onChange={onChange}
      />
      {/* Visible alert is the single error announcement. */}
      {error && <p role="alert">{error}</p>}
      {/* The 500,000-character limit alert is rendered by TextInputArea; not repeated here. */}
      {loaded && (
        <p role="status">{strings.input.fileLoaded(loaded.fileName, fmt(loaded.charCount))}</p>
      )}
    </div>
  );
}

export default FileUploadZone;
