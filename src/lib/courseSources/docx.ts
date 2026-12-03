// Texto de un .docx sin IA ni dependencias: un docx es un ZIP y el contenido esta en word/document.xml.
// Se conservan parrafos, filas de tabla (celdas separadas por " | ") y se marcan los elementos de lista.
// Limite conocido: la numeracion automatica de Word y las imagenes no son texto y no se leen.

import { inflateRawSync } from 'node:zlib';

const MAX_XML_BYTES = 8 * 1024 * 1024;

function readZipEntry(buf: Buffer, name: string): Buffer | null {
  // Fin del directorio central (firma 0x06054b50), buscado desde el final.
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 65535; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) return null;
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + nameLen) === name) {
      if (local + 30 > buf.length) return null;
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      if (method === 0) return data.length <= MAX_XML_BYTES ? data : null;
      // El tope evita que un archivo comprimido minusculo se infle hasta agotar la memoria.
      return method === 8 ? inflateRawSync(data, { maxOutputLength: MAX_XML_BYTES }) : null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string): string =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });

export function documentXmlToText(xml: string): string {
  let out = '';
  let inCell = 0;
  // Solo interesan: texto (w:t y m:t de ecuaciones), saltos, tabuladores, fin de parrafo/celda/fila y marca de lista.
  const re = /<(?:w|m):t(?:\s[^>]*)?>([^<]*)<\/(?:w|m):t>|<w:(tab|br|cr|numPr|tc)\b[^>]*>|<\/w:(p|tc|tr)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const [, text, open, close] = m;
    if (text !== undefined) out += decode(text);
    else if (open === 'tab') out += ' ';
    else if (open === 'br' || open === 'cr') out += '\n';
    else if (open === 'numPr') out += '- ';
    else if (open === 'tc') inCell++;
    else if (close === 'p') out += inCell > 0 ? ' ' : '\n';
    else if (close === 'tc') {
      inCell = Math.max(0, inCell - 1);
      out = `${out.trimEnd()} | `;
    } else if (close === 'tr') out = `${out.replace(/ \| $/, '')}\n`;
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function docxToText(bytes: Uint8Array): string {
  const buf = Buffer.from(bytes);
  const xml = readZipEntry(buf, 'word/document.xml');
  if (!xml) throw new Error('El archivo no es un Word (.docx) valido.');
  return documentXmlToText(xml.toString('utf8'));
}
