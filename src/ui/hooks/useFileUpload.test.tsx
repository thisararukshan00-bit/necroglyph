import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useFileUpload } from './useFileUpload';
import { createInputBufferManager, MAX_INPUT_CHARS } from '../../inputBuffer/inputBufferManager';
import { strings } from '../../i18n/en';
import * as fileLoading from '../fileLoading';

afterEach(() => vi.restoreAllMocks());

describe('useFileUpload', () => {
  it('replaces previous content with a .txt file and sets loaded', async () => {
    const manager = createInputBufferManager();
    manager.write('old');
    const { result } = renderHook(() => useFileUpload(manager));
    let ok = false;
    await act(async () => {
      ok = await result.current.handleFile(new File(['hello'], 'a.txt'));
    });
    expect(ok).toBe(true);
    expect(manager.read()).toBe('hello');
    expect(result.current.loaded).toEqual({ fileName: 'a.txt', charCount: 5 });
    expect(result.current.error).toBeNull();
    expect(result.current.limitReached).toBe(false);
    expect(result.current.loading).toBe(false);
  });

  it('sets error and leaves the manager unchanged for an unsupported file', async () => {
    const manager = createInputBufferManager();
    manager.write('keep');
    const { result } = renderHook(() => useFileUpload(manager));
    let ok = true;
    await act(async () => {
      ok = await result.current.handleFile(new File(['x'], 'a.pdf'));
    });
    expect(ok).toBe(false);
    expect(result.current.error).toBe(strings.fileErrors.unsupportedType('.pdf'));
    expect(manager.read()).toBe('keep');
    expect(result.current.loaded).toBeNull();
  });

  it('flags limitReached for over-limit text', async () => {
    const manager = createInputBufferManager();
    const { result } = renderHook(() => useFileUpload(manager));
    await act(async () => {
      await result.current.handleFile(new File([new Uint8Array(MAX_INPUT_CHARS + 5).fill(0x41)], 'b.txt'));
    });
    expect(result.current.limitReached).toBe(true);
    expect(result.current.loaded?.charCount).toBe(MAX_INPUT_CHARS);
  });

  it('returns false for null/undefined', async () => {
    const { result } = renderHook(() => useFileUpload(createInputBufferManager()));
    await act(async () => {
      expect(await result.current.handleFile(null)).toBe(false);
      expect(await result.current.handleFile(undefined)).toBe(false);
    });
  });

  it('ignores a stale first result that resolves after a second call', async () => {
    const manager = createInputBufferManager();
    let resolveFirst!: (v: Awaited<ReturnType<typeof fileLoading.loadFile>>) => void;
    const first = new Promise<Awaited<ReturnType<typeof fileLoading.loadFile>>>((r) => (resolveFirst = r));
    vi.spyOn(fileLoading, 'loadFile').mockImplementation((f: File) =>
      f.name === 'first.txt'
        ? first
        : Promise.resolve({ ok: true as const, value: { fileName: 'second.txt', text: 'two' } }),
    );
    const { result } = renderHook(() => useFileUpload(manager));
    let p1!: Promise<boolean>;
    await act(async () => {
      p1 = result.current.handleFile(new File(['1'], 'first.txt'));
      await result.current.handleFile(new File(['2'], 'second.txt'));
    });
    await act(async () => {
      resolveFirst({ ok: true, value: { fileName: 'first.txt', text: 'one' } });
      expect(await p1).toBe(false);
    });
    expect(manager.read()).toBe('two');
    expect(result.current.loaded?.fileName).toBe('second.txt');
  });
});
