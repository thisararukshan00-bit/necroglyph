import { strings } from '../i18n/en';
import { decodeCP1252 } from '../inputBuffer/cp1252';
import { extractDocx } from '../docxExtractor/extractor';
import type { Result } from '../languagePacks/types';

/**
 * Maximum upload size. The UI copy says "10 MB"; we read that as 10 MiB
 * (10 * 1024 * 1024 bytes), the usual binary interpretation for file limits.
 */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export interface LoadedFile {
  fileName: string;
  text: string;
  fontHint?: string;
}

function readBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Validates and reads a .txt or .docx file. The error string is a user-facing
 * message. Type and size are checked before any bytes are read.
 */
export async function loadFile(file: File): Promise<Result<LoadedFile, string>> {
  const name = file.name;
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  const ext = dot >= 0 ? lower.slice(dot) : '';
  if (ext !== '.txt' && ext !== '.docx') {
    return { ok: false, error: strings.fileErrors.unsupportedType(ext || '(none)') };
  }
  if (file.size > MAX_FILE_BYTES) {
    return { ok: false, error: strings.fileErrors.tooLarge };
  }

  const buffer = await readBuffer(file);
  if (ext === '.txt') {
    return { ok: true, value: { fileName: name, text: decodeCP1252(new Uint8Array(buffer)) } };
  }

  const res = await extractDocx(buffer);
  if (!res.ok) {
    return {
      ok: false,
      error: res.error.kind === 'empty' ? strings.fileErrors.emptyDocx : strings.fileErrors.malformedDocx,
    };
  }
  const value: LoadedFile = { fileName: name, text: res.value.text };
  if (res.value.fontHint) value.fontHint = res.value.fontHint;
  return { ok: true, value };
}
