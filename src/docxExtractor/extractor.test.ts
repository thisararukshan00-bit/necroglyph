import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { extractDocx, KNOWN_LEGACY_FONTS } from './extractor';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

async function makeDocx(bodyXml: string, extraFiles: Record<string, string> = {}): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>',
  );
  zip.file('word/document.xml', `<w:document xmlns:w="${W}"><w:body>${bodyXml}</w:body></w:document>`);
  for (const [name, content] of Object.entries(extraFiles)) zip.file(name, content);
  return zip.generateAsync({ type: 'uint8array' });
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function r(text: string, font?: string, attr = 'w:ascii'): string {
  const rPr = font ? `<w:rPr><w:rFonts ${attr}="${esc(font)}"/></w:rPr>` : '';
  return `<w:r>${rPr}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
}
const p = (...runs: string[]) => `<w:p>${runs.join('')}</w:p>`;

describe('extractDocx', () => {
  it('joins paragraphs with a single LF and no trailing newline', async () => {
    const res = await extractDocx(await makeDocx(p(r('first')) + p(r('second'))));
    expect(res).toEqual({ ok: true, value: { text: 'first\nsecond' } });
  });

  it('preserves whitespace and concatenates runs in order', async () => {
    const res = await extractDocx(await makeDocx(p(r('  a   b  '))));
    expect(res.ok && res.value.text).toBe('  a   b  ');
    const res2 = await extractDocx(await makeDocx(p(r('x '), r(' y'), r('z'))));
    expect(res2.ok && res2.value.text).toBe('x  yz');
  });

  it('maps w:tab to tab and w:br to newline', async () => {
    const body = '<w:p><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t></w:r></w:p>';
    const res = await extractDocx(await makeDocx(body));
    expect(res.ok && res.value.text).toBe('a\tb\nc');
  });

  it('excludes table cell text', async () => {
    const body = p(r('before')) + `<w:tbl><w:tr><w:tc>${p(r('CELL'))}</w:tc></w:tr></w:tbl>` + p(r('after'));
    const res = await extractDocx(await makeDocx(body));
    expect(res.ok && res.value.text).toBe('before\nafter');
  });

  describe('font hint', () => {
    it('recognises FM Abhaya and its variants', async () => {
      for (const f of ['FM Abhaya', 'FMAbhaya', 'fm-abhaya']) {
        const res = await extractDocx(await makeDocx(p(r('x', f))));
        expect(res.ok && res.value.fontHint).toBe('FM Abhaya');
      }
    });

    it('recognises DL-Manel via w:hAnsi', async () => {
      const res = await extractDocx(await makeDocx(p(r('x', 'DL-Manel', 'w:hAnsi'))));
      expect(res.ok && res.value.fontHint).toBe('DL-Manel');
    });

    it('uses the first recognised font in document order', async () => {
      const body = p(r('a', 'Arial'), r('b', 'DL-Manel'), r('c', 'FM Abhaya'));
      const res = await extractDocx(await makeDocx(body));
      expect(res.ok && res.value.fontHint).toBe('DL-Manel');
    });

    it('leaves fontHint undefined for unrecognised fonts', async () => {
      const res = await extractDocx(await makeDocx(p(r('x', 'Arial'))));
      expect(res.ok).toBe(true);
      expect(res.ok && res.value.fontHint).toBeUndefined();
    });

    it('lists the known legacy fonts', () => {
      expect(KNOWN_LEGACY_FONTS).toEqual(expect.arrayContaining(['FM Abhaya', 'DL-Manel']));
    });
  });

  it('returns FM Abhaya legacy text unchanged with its font hint', async () => {
    const res = await extractDocx(await makeDocx(p(r('› ,xldj', 'FM Abhaya'))));
    expect(res).toEqual({ ok: true, value: { text: '› ,xldj', fontHint: 'FM Abhaya' } });
  });

  it('reports empty for no paragraphs or whitespace-only paragraphs', async () => {
    for (const body of ['', p(r('   ')) + p(r(' \t '))]) {
      const res = await extractDocx(await makeDocx(body));
      expect(res).toEqual({ ok: false, error: { kind: 'empty' } });
    }
  });

  describe('malformed input', () => {
    it('rejects non-zip bytes', async () => {
      const bytes = new Uint8Array(64).map((_, i) => (i * 37 + 11) % 256);
      const res = await extractDocx(bytes);
      expect(res.ok).toBe(false);
      expect(!res.ok && res.error.kind).toBe('malformed');
      expect('value' in res).toBe(false);
    });

    it('rejects a zip without word/document.xml', async () => {
      const zip = new JSZip();
      zip.file('hello.txt', 'hi');
      const res = await extractDocx(await zip.generateAsync({ type: 'uint8array' }));
      expect(!res.ok && res.error.kind).toBe('malformed');
      expect('value' in res).toBe(false);
    });

    it('rejects broken XML in document.xml', async () => {
      const zip = new JSZip();
      zip.file('word/document.xml', '<w:document xmlns:w="' + W + '"><w:body><w:p>');
      const res = await extractDocx(await zip.generateAsync({ type: 'uint8array' }));
      expect(!res.ok && res.error.kind).toBe('malformed');
      expect('value' in res).toBe(false);
    });
  });

  it('accepts ArrayBuffer and Uint8Array input', async () => {
    const bytes = await makeDocx(p(r('same')));
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const a = await extractDocx(bytes);
    const b = await extractDocx(ab);
    expect(a).toEqual(b);
    expect(a.ok && a.value.text).toBe('same');
  });
});
