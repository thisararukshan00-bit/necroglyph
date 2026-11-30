import { describe, it, expect, vi } from 'vitest';
import JSZip from 'jszip';
import { loadFile, MAX_FILE_BYTES } from './fileLoading';
import { strings } from '../i18n/en';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

async function makeDocxBytes(paras: string[], font?: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const rPr = font ? `<w:rPr><w:rFonts w:ascii="${font}"/></w:rPr>` : '';
  const body = paras.map((t) => `<w:p><w:r>${rPr}<w:t>${t}</w:t></w:r></w:p>`).join('');
  zip.file('word/document.xml', `<w:document xmlns:w="${W}"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: 'arraybuffer' });
}

describe('loadFile', () => {
  it('rejects unsupported extensions without reading', async () => {
    const f = new File(['x'], 'a.PDF');
    const spy = vi.spyOn(f, 'arrayBuffer');
    expect(await loadFile(f)).toEqual({ ok: false, error: strings.fileErrors.unsupportedType('.pdf') });
    expect(spy).not.toHaveBeenCalled();
  });

  it('reports (none) when there is no extension', async () => {
    const res = await loadFile(new File(['x'], 'README'));
    expect(res).toEqual({ ok: false, error: strings.fileErrors.unsupportedType('(none)') });
  });

  it('rejects files over 10 MiB without reading', async () => {
    const f = new File(['x'], 'big.txt');
    Object.defineProperty(f, 'size', { value: MAX_FILE_BYTES + 1 });
    const spy = vi.spyOn(f, 'arrayBuffer');
    expect(await loadFile(f)).toEqual({ ok: false, error: strings.fileErrors.tooLarge });
    expect(spy).not.toHaveBeenCalled();
  });

  it('decodes .txt as CP1252', async () => {
    const a = await loadFile(new File([new Uint8Array([0x59, 0x25, 0x53, 0x20, 0x2c, 0x78, 0x6c, 0x64]).buffer], 'a.txt'));
    expect(a).toEqual({ ok: true, value: { fileName: 'a.txt', text: 'Y%S ,xld' } });
    const b = await loadFile(new File([new Uint8Array([0x80]).buffer], 'b.TXT'));
    expect(b.ok && b.value.text).toBe('€');
  });

  it('extracts .docx text and font hint', async () => {
    const bytes = await makeDocxBytes(['one', 'two'], 'FM Abhaya');
    const res = await loadFile(new File([bytes], 'd.docx'));
    expect(res).toEqual({ ok: true, value: { fileName: 'd.docx', text: 'one\ntwo', fontHint: 'FM Abhaya' } });
  });

  it('maps empty docx', async () => {
    const res = await loadFile(new File([await makeDocxBytes([''])], 'e.docx'));
    expect(res).toEqual({ ok: false, error: strings.fileErrors.emptyDocx });
  });

  it('maps malformed docx', async () => {
    const res = await loadFile(new File(['not a zip'], 'm.docx'));
    expect(res).toEqual({ ok: false, error: strings.fileErrors.malformedDocx });
  });
});
