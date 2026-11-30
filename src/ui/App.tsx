import React, { useEffect, useRef, useState } from 'react';
import '../styles/theme.css';
import { strings } from '../i18n/en';
import { createInputBufferManager } from '../inputBuffer/inputBufferManager';
import { createLoader } from '../languagePacks/loader';
import type { LanguagePackRegistry } from '../languagePacks/loader';
import { unlockAudio } from '../styles/typewriter';
import { AriaLiveRegion, useAnnouncer } from './components/AriaLiveRegion';
import { ConversionOutput } from './components/ConversionOutput';
import { ConversionReport } from './components/ConversionReport';
import { EncodingSelector } from './components/EncodingSelector';
import { FileUploadZone } from './components/FileUploadZone';
import { HauntedHeader } from './components/HauntedHeader';
import { TextInputArea } from './components/TextInputArea';
import { useConversion } from './hooks/useConversion';
import { useDetection } from './hooks/useDetection';

export default function App(): React.ReactElement {
  const [registry, setRegistry] = useState<LanguagePackRegistry | null>(null);
  const [manager] = useState(() => createInputBufferManager());
  const [override, setOverride] = useState<string | null>(null);
  const [sourceFileName, setSourceFileName] = useState<string | undefined>(undefined);
  const { polite, assertive, announce } = useAnnouncer();
  const detection = useDetection(registry, manager);
  const conversion = useConversion(registry);
  const { reset: resetDetection } = detection;
  const { reset: resetConversion } = conversion;
  const lastRunText = useRef<string | null>(null);
  const overrideRef = useRef<HTMLSelectElement>(null);
  const [inputEmpty, setInputEmpty] = useState(() => manager.charCount() === 0);

  useEffect(() => {
    let cancelled = false;
    createLoader()
      .loadAll()
      .then((r) => {
        if (!cancelled) setRegistry(r);
      })
      .catch((e: unknown) => console.error('Language packs failed to load', e));
    return () => {
      cancelled = true;
    };
  }, []);

  // The debounced notification arrives after a Detect/Convert click on the same text, so it
  // must not wipe those fresh results. Any real edit clears detection results and the
  // conversion output (user decision); the manual override is kept.
  useEffect(
    () =>
      manager.subscribe((text) => {
        if (text === lastRunText.current) return;
        lastRunText.current = null;
        resetDetection();
        resetConversion();
      }),
    [manager, resetDetection, resetConversion],
  );

  useEffect(() => {
    setInputEmpty(manager.charCount() === 0);
    return manager.subscribe(() => setInputEmpty(manager.charCount() === 0));
  }, [manager]);

  // Guide the user to pick an encoding; we never guess an encoding.
  useEffect(() => {
    if (conversion.error === strings.conversion.noEncodingSelected) overrideRef.current?.focus();
  }, [conversion.error]);

  const onConvert = (): void => {
    lastRunText.current = manager.read();
    // Must run synchronously in the click handler (user gesture).
    void unlockAudio();
    let encodingName = override;
    if (encodingName === null) {
      const found = detection.runDetection();
      encodingName = found.length > 0 && !found[0].lowConfidence ? found[0].encodingName : null;
    }
    conversion.convertText(manager.read(), encodingName);
  };

  const loading = registry === null;

  return (
    <>
      <HauntedHeader />
      <main>
        <TextInputArea manager={manager} />
        <div className="toolbar">
          <FileUploadZone manager={manager} onLoaded={(name) => setSourceFileName(name)} />
          <div className="actions">
            <button
              type="button"
              aria-label={strings.aria.detectButton}
              disabled={loading}
              onClick={() => {
                lastRunText.current = manager.read();
                detection.runDetection();
              }}
            >
              {strings.buttons.detect}
            </button>
            <button
              type="button"
              aria-label={strings.aria.convertButton}
              disabled={loading}
              onClick={onConvert}
            >
              {strings.buttons.convert}
            </button>
          </div>
        </div>
        <EncodingSelector
          results={detection.results}
          packs={registry?.getAll() ?? []}
          selected={override}
          onSelect={setOverride}
          overrideSelectRef={overrideRef}
          inputEmpty={inputEmpty}
        />
        {/* Unsaveable output is not shown at all (no partial output, Req 9.8). */}
        {conversion.error && <p role="alert">{conversion.error}</p>}
        <ConversionOutput
          result={conversion.result}
          input={conversion.input}
          pack={conversion.pack}
          sourceFileName={sourceFileName}
          onAnnounce={announce}
          renderReport={(r) => <ConversionReport result={r} />}
        />
      </main>
      <AriaLiveRegion polite={polite} assertive={assertive} />
    </>
  );
}
