import { useEffect, useId, useState } from 'react';
import type { ChangeEvent } from 'react';
import { MAX_INPUT_CHARS } from '../../inputBuffer/inputBufferManager';
import type { InputBufferManager } from '../../inputBuffer/inputBufferManager';
import { strings } from '../../i18n/en';

export interface TextInputAreaProps {
  manager: InputBufferManager;
  id?: string;
}

const numberFormat = new Intl.NumberFormat('en');
const fmt = (n: number): string => numberFormat.format(n);

export function TextInputArea({ manager, id }: TextInputAreaProps) {
  const [value, setValue] = useState<string>(() => manager.read());
  const [count, setCount] = useState<number>(() => manager.charCount());
  const generatedId = useId();
  const messageId = `${id ?? generatedId}-limit`;

  // Reflect external replacements (file upload, Task 17.4) in the textarea.
  useEffect(() => {
    const sync = (text: string): void => {
      setValue(text);
      setCount(manager.charCount());
    };
    sync(manager.read());
    return manager.subscribe(sync);
  }, [manager]);

  function handleChange(e: ChangeEvent<HTMLTextAreaElement>): void {
    // The manager only appends, so replace its content with the edited value.
    // clear() also resets the font hint; keep it so that editing a pasted or
    // uploaded document does not lose the hint used by detection.
    // Done synchronously so the buffer is current within 100 ms (Req 1.2).
    // No trimming or normalisation (Req 1.4).
    const hint = manager.getFontHint();
    manager.clear();
    manager.write(e.target.value, hint);
    setValue(manager.read()); // shows truncated text if the limit was hit
    setCount(manager.charCount());
  }

  // Paste (Req 1.5): intentionally no custom paste handler and no decodeCP1252.
  // Browsers deliver clipboard text as Unicode characters, which for legacy-font
  // text are already the CP1252-derived glyph characters (e.g. U+203A for byte
  // 0x9B). decodeCP1252 is only for raw .txt bytes (Task 17.4).
  // No maxLength: it counts UTF-16 units, while the manager counts code points.
  // CRLF: the DOM textarea normalises CRLF to LF before our handler sees it, so
  // typed/pasted CRLF is stored as LF. This is an accepted limitation (user decision).
  // Derived from the count, which is refreshed on every edit and external sync
  // (e.g. an uploaded file), so the message shows as soon as the buffer is full.
  const showLimit = count >= MAX_INPUT_CHARS;

  return (
    <div className="text-input-area">
      <textarea
        id={id}
        className="mono"
        value={value}
        onChange={handleChange}
        aria-label={strings.aria.textInput}
        aria-describedby={showLimit ? messageId : undefined}
        placeholder={strings.input.placeholder}
        spellCheck={false}
      />
      <div className="text-input-count">
        <span>{strings.input.counterLabel}: </span>
        <span data-testid="char-count">{`${fmt(count)} / ${fmt(MAX_INPUT_CHARS)}`}</span>
      </div>
      {showLimit && (
        <p id={messageId} role="alert">
          {strings.input.charLimitReached(fmt(MAX_INPUT_CHARS))}
        </p>
      )}
    </div>
  );
}
