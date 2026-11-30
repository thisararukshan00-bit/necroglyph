import { useCallback, useState } from 'react';
import { convert } from '../../converter/converter';
import { strings } from '../../i18n/en';
import type { LanguagePackRegistry } from '../../languagePacks/loader';
import { withPackPostProcess } from '../../languagePacks/postProcessors';
import type { ConversionResult, LanguagePack } from '../../languagePacks/types';
import { serialise } from '../../prettyPrinter/prettyPrinter';

export interface UseConversion {
  result: ConversionResult | null;
  input: string;
  pack: LanguagePack | null;
  error: string | null;
  convertText: (input: string, encodingName: string | null) => ConversionResult | null;
  reset: () => void;
}

/**
 * Runs conversions and holds the latest outcome.
 *
 * Errors are not announced here. The App renders `error` in a visible
 * `role="alert"` element, which is the single screen-reader announcement.
 */
export function useConversion(registry: LanguagePackRegistry | null): UseConversion {
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [input, setInput] = useState('');
  const [pack, setPack] = useState<LanguagePack | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fail = useCallback((message: string): null => {
    // No partial output (Req 9.8): clear any previous result.
    setResult(null);
    setError(message);
    return null;
  }, []);

  const convertText = useCallback(
    (text: string, encodingName: string | null): ConversionResult | null => {
      const selected = encodingName !== null && registry ? registry.getByName(encodingName) : undefined;
      if (!selected) return fail(strings.conversion.noEncodingSelected);

      const r = convert(text, withPackPostProcess(selected));

      // The output could not be downloaded or copied safely (lone surrogate or
      // too long), so we report an error instead of showing it.
      if (!serialise(r.unicodeOutput).ok) return fail(strings.conversion.serialisationError);

      setResult(r);
      setInput(text);
      // Original registry pack: ConversionOutput uses its expectedUnicodeBlocks.
      setPack(selected);
      setError(null);
      return r;
    },
    [registry, fail],
  );

  const reset = useCallback(() => {
    setResult(null);
    setInput('');
    setPack(null);
    setError(null);
  }, []);

  return { result, input, pack, error, convertText, reset };
}
