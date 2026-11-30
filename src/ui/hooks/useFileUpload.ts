import { useCallback, useRef, useState } from 'react';
import type { InputBufferManager } from '../../inputBuffer/inputBufferManager';
import { strings } from '../../i18n/en';
import { loadFile } from '../fileLoading';

export interface LoadedInfo {
  fileName: string;
  charCount: number;
}

export interface UseFileUpload {
  loaded: LoadedInfo | null;
  error: string | null;
  limitReached: boolean;
  loading: boolean;
  handleFile: (file: File | undefined | null) => Promise<boolean>;
}

/**
 * File upload state for the input buffer (Req 2.1-2.8, 8.3).
 *
 * Errors are exposed as `error` and the component renders them in a visible
 * role="alert" element. That is the only announcement; no extra assertive
 * announcer message is sent (user decision).
 */
export function useFileUpload(
  manager: InputBufferManager,
  callbacks?: {
    onLoaded?: (fileName: string, charCount: number) => void;
    onError?: (message: string) => void;
  },
): UseFileUpload {
  // Optional notification hooks (not part of the returned state); kept in a ref
  // so handleFile stays stable. Called only for non-stale results.
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;
  const [loaded, setLoaded] = useState<LoadedInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);

  const handleFile = useCallback(
    async (file: File | undefined | null): Promise<boolean> => {
      if (!file) return false;
      // Sequence counter: if another file is handled while this one is still
      // loading, this call's result is stale and must not touch state or the buffer.
      const mine = ++seq.current;
      setLoading(true);
      let res: Awaited<ReturnType<typeof loadFile>>;
      try {
        res = await loadFile(file);
      } catch {
        if (mine !== seq.current) return false;
        setLoading(false);
        const msg = strings.fileErrors.unreadable;
        setError(msg);
        cbRef.current?.onError?.(msg);
        return false;
      }
      if (mine !== seq.current) return false;
      setLoading(false);
      if (!res.ok) {
        // Manager is left untouched (Req 2.5/2.6/2.8).
        setError(res.error);
        cbRef.current?.onError?.(res.error);
        return false;
      }
      // Replace semantics (Req 2.2/2.3): clear, then write.
      manager.clear();
      const w = manager.write(res.value.text, res.value.fontHint);
      setLoaded({ fileName: res.value.fileName, charCount: manager.charCount() });
      setLimitReached(w.rejected);
      setError(null);
      cbRef.current?.onLoaded?.(res.value.fileName, manager.charCount());
      return true;
    },
    [manager],
  );

  return { loaded, error, limitReached, loading, handleFile };
}

export default useFileUpload;
