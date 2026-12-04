// Text from an assignment file, read in the browser (ADR 0009): the file itself is never uploaded,
// only the text the visitor then chooses to send. Plain text and Markdown as they are; .docx by
// unzipping word/document.xml (DecompressionStream, no library); .pdf with pdf.js, a separate chunk
// loaded only when a PDF is chosen (self-hosted, no eval).

export const MAX_FILE = 10 * 1024 * 1024;
const KINDS = { txt: 'text', md: 'text', markdown: 'text', text: 'text', docx: 'docx', pdf: 'pdf' };

/** @returns {'text'|'docx'|'pdf'|null} */
export function kindOf(name) {
  return KINDS[String(name).toLowerCase().split('.').pop()] ?? null;
}

/**
 * @param {File} file
 * @returns {Promise<string>} the text; throws Error with code 'type' | 'size' | 'read' | 'empty'
 */
export async function extractText(file) {
  const kind = kindOf(file.name);
  if (!kind) throw Object.assign(new Error('type'), { code: 'type' });
  if (file.size > MAX_FILE) throw Object.assign(new Error('size'), { code: 'size' });
  let text;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    text = kind === 'text' ? new TextDecoder().decode(bytes)
      : kind === 'docx' ? docxText(await unzipEntry(bytes, 'word/document.xml'))
      : await pdfText(bytes);
  } catch (e) {
    throw Object.assign(new Error('read'), { code: 'read', cause: e });
  }
  text = tidy(text);
  if (!text) throw Object.assign(new Error('empty'), { code: 'empty' });
  return text;
}

/** Collapse runs of spaces, keep paragraphs. */
export function tidy(text) {
  return String(text).replace(/\r\n?/g, '\n').replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- .docx ----------

/** The text of word/document.xml: paragraphs become lines, tabs and breaks spaces or newlines. */
export function docxText(xml) {
  const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
  let out = '';
  for (const m of xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<\/w:p>|<w:tab\/>|<w:(?:br|cr)\b[^>]*\/>/g)) {
    out += m[1] !== undefined ? decode(m[1]) : m[0] === '</w:p>' ? '\n' : m[0] === '<w:tab/>' ? '\t' : '\n';
  }
  return out;
}

/** One entry of a zip archive, as text (stored or deflated), read from the central directory. */
export async function unzipEntry(bytes, name) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('bad zip directory');
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), commentLen = view.getUint16(p + 32, true);
    const offset = view.getUint32(p + 42, true);
    const entry = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (entry !== name) continue;
    const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
    const data = bytes.subarray(start, start + size);
    if (method === 0) return dec.decode(data);
    if (method !== 8) throw new Error('unsupported compression');
    const out = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(out).text();
  }
  throw new Error(`${name} not found`);
}

// ---------- .pdf ----------

async function pdfText(bytes) {
  const pdfjs = await import('pdfjs-dist/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/assets/pdf.worker.min.js';
  const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  try {
    for (let i = 1; i <= Math.min(doc.numPages, 40); i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let line = ''; const lines = [];
      for (const item of content.items) {
        if (typeof item.str !== 'string') continue;
        line += item.str;
        if (item.hasEOL) { lines.push(line); line = ''; }
      }
      if (line) lines.push(line);
      pages.push(lines.join('\n'));
    }
  } finally { task.destroy(); }
  return pages.join('\n\n');
}
