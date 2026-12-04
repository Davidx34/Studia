// Convertir lo que suba el profesor (PDF, Word, texto o texto pegado) en texto. Flexible a proposito: lo que no se pueda leer
// (un .doc antiguo, una foto) se explica y se puede pegar como texto.

import { convertPdfToMarkdown } from '@/lib/materials/pdfToMarkdown';
import { docxToText } from './docx';
import { SOURCE_LIMITS } from './types';

export type ExtractResult = { ok: true; text: string; warnings: string[] } | { ok: false; message: string };

export interface ExtractDeps {
  pdf?: (bytes: Uint8Array) => Promise<{ markdown: string; report?: { warnings: string[] } }>;
}

export async function extractSourceText(filename: string, bytes: Uint8Array, deps: ExtractDeps = {}): Promise<ExtractResult> {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  let text = '';
  const warnings: string[] = [];
  try {
    if (ext === 'pdf') {
      const r = await (deps.pdf ?? convertPdfToMarkdown)(bytes);
      text = r.markdown;
      warnings.push(...(r.report?.warnings ?? []));
    } else if (ext === 'docx') {
      text = docxToText(bytes);
      warnings.push('En Word no se leen las imágenes ni la numeración automática: revisa que no falte nada.');
    } else if (ext === 'txt' || ext === 'md' || ext === 'markdown') {
      text = new TextDecoder('utf-8').decode(bytes);
    } else {
      return { ok: false, message: 'Formato no admitido. Sube PDF, Word (.docx) o texto, o pega el contenido. Un .doc antiguo se puede guardar como .docx.' };
    }
  } catch (e) {
    console.warn('[COURSE_SOURCE_EXTRACT]', e instanceof Error ? e.message.slice(0, 200) : 'desconocido');
    return { ok: false, message: 'No se pudo leer el archivo. Prueba con otro formato o pega el contenido como texto.' };
  }
  // Postgres no admite el caracter nulo en texto. Los saltos de Windows (\r\n, lo que envia un cuadro de texto) se unifican: con \r la clave de respuestas no se leia.
  text = text.split(String.fromCharCode(0)).join('').replace(/\r\n?/g, '\n').trim();
  if (text.length < SOURCE_LIMITS.minChars) return { ok: false, message: 'Casi no se encontró texto (si es un escaneo o una foto, pega el contenido como texto).' };
  if (text.length > SOURCE_LIMITS.maxChars) return { ok: false, message: 'El documento es demasiado largo. Sube solo la guía o solo el examen.' };
  return { ok: true, text, warnings };
}
