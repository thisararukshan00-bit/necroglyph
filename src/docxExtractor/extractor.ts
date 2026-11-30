/**
 * DOCX text extractor.
 *
 * Deviation from the task text: reads `word/document.xml` directly with JSZip
 * and DOMParser instead of `mammoth.extractRawText`. Mammoth joins paragraphs
 * with "\n\n", includes table text, and exposes no run font names, which
 * conflicts with Req 2.3/9.1 (tables excluded), 9.2 (single LF) and 2.4 (font hint).
 *
 * Password-protected .docx files are OLE containers, not zips, so JSZip fails
 * on them and they are reported as `malformed` (Req 9.3).
 */
import JSZip from 'jszip';
import type { DocxExtractError, DocxExtractResult, Result } from '../languagePacks/types';

export const KNOWN_LEGACY_FONTS: readonly string[] = ['FM Abhaya', 'DL-Manel'];

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const FONT_ATTRS = ['ascii', 'hAnsi', 'cs', 'eastAsia'] as const;

const normalizeFont = (s: string): string => s.toLowerCase().replace(/[\s\-_]+/g, '');

function matchLegacyFont(value: string): string | undefined {
  const n = normalizeFont(value);
  return KNOWN_LEGACY_FONTS.find((f) => normalizeFont(f) === n);
}

function insideTable(el: Element, body: Element): boolean {
  for (let p = el.parentNode; p && p !== body; p = p.parentNode) {
    if (p.nodeType === 1 && (p as Element).namespaceURI === W_NS && (p as Element).localName === 'tbl') {
      return true;
    }
  }
  return false;
}

/** Text of one paragraph. `w:t` verbatim, `w:tab` -> "\t", `w:br`/`w:cr` -> "\n". `w:delText` is ignored. */
function paragraphText(p: Element): string {
  let out = '';
  const walk = (node: Node): void => {
    for (let c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      const el = c as Element;
      if (el.namespaceURI === W_NS) {
        switch (el.localName) {
          case 't': out += el.textContent ?? ''; continue;
          case 'tab': out += '\t'; continue;
          case 'br':
          case 'cr': out += '\n'; continue;
          case 'delText': continue;
        }
      }
      walk(el);
    }
  };
  walk(p);
  return out;
}

/**
 * Extract paragraph text from a .docx buffer. Body paragraphs outside tables only;
 * headers/footers (other parts) are ignored, and text boxes/nested content are not
 * specially handled. Never returns partial text on error.
 */
export async function extractDocx(
  buffer: ArrayBuffer | Uint8Array,
): Promise<Result<DocxExtractResult, DocxExtractError>> {
  const malformed = (message: string): Result<DocxExtractResult, DocxExtractError> => ({
    ok: false,
    error: { kind: 'malformed', message },
  });

  let xml: string;
  try {
    const zip = await JSZip.loadAsync(buffer);
    const file = zip.file('word/document.xml');
    if (!file) return malformed('word/document.xml not found');
    xml = await file.async('string');
  } catch (e) {
    return malformed(e instanceof Error ? e.message : 'Unable to read DOCX archive');
  }

  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) return malformed('Invalid document.xml');
  const body = doc.getElementsByTagNameNS(W_NS, 'body')[0];
  if (!body) return malformed('Missing w:body');

  const paragraphs: string[] = [];
  for (const p of Array.from(body.getElementsByTagNameNS(W_NS, 'p'))) {
    if (!insideTable(p, body)) paragraphs.push(paragraphText(p));
  }
  const text = paragraphs.join('\n');
  if (text.trim() === '') return { ok: false, error: { kind: 'empty' } };

  let fontHint: string | undefined;
  for (const f of Array.from(body.getElementsByTagNameNS(W_NS, 'rFonts'))) {
    for (const a of FONT_ATTRS) {
      const v = f.getAttributeNS(W_NS, a);
      const hit = v ? matchLegacyFont(v) : undefined;
      if (hit) { fontHint = hit; break; }
    }
    if (fontHint) break;
  }

  return { ok: true, value: fontHint ? { text, fontHint } : { text } };
}
