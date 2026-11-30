import { describe, it, expect } from 'vitest';
import { downloadName, withDownloadName, safeExternalUrl, viewerKind, visibleToStudent, youtubeEmbedUrl, youtubeId } from './viewer';

const ID = 'dQw4w9WgXcQ';

describe('youtubeId', () => {
  it('reconoce las formas habituales', () => {
    for (const u of [`https://www.youtube.com/watch?v=${ID}&t=10`, `https://youtu.be/${ID}?si=x`, `https://m.youtube.com/shorts/${ID}`, `https://youtube.com/embed/${ID}`, `https://www.youtube.com/live/${ID}`]) {
      expect(youtubeId(u)).toBe(ID);
    }
  });
  it('rechaza dominios que imitan, esquemas raros e ids invalidos', () => {
    for (const u of [`https://youtube.com.evil.com/watch?v=${ID}`, `https://evil.com/youtu.be/${ID}`, `javascript:alert('${ID}')`, 'https://youtube.com/watch?v=corto', 'https://youtube.com/@canal', 'https://youtu.be/', 'no es url', '']) {
      expect(youtubeId(u)).toBeNull();
    }
  });
  it('el reproductor usa el dominio sin cookies', () => {
    expect(youtubeEmbedUrl(ID)).toBe(`https://www.youtube-nocookie.com/embed/${ID}?rel=0`);
  });
});

describe('safeExternalUrl', () => {
  it('solo http y https', () => {
    expect(safeExternalUrl('https://example.org/a')).toBe('https://example.org/a');
    for (const u of ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', '', null]) expect(safeExternalUrl(u)).toBeNull();
  });
});

describe('viewerKind', () => {
  const file = (mime: string) => ({ source_type: 'file', storage_path: 'c/x', mime_type: mime });
  it('por tipo de archivo', () => {
    expect(viewerKind(file('application/pdf'))).toBe('pdf');
    expect(viewerKind(file('text/markdown'))).toBe('texto');
    expect(viewerKind(file('application/msword'))).toBe('documento');
  });
  it('enlaces, videos y apuntes', () => {
    expect(viewerKind({ source_type: 'link', external_url: `https://youtu.be/${ID}` })).toBe('video');
    expect(viewerKind({ source_type: 'youtube', external_url: `https://youtu.be/${ID}` })).toBe('video');
    expect(viewerKind({ source_type: 'link', external_url: 'https://example.org' })).toBe('enlace');
    expect(viewerKind({ source_type: 'notebooklm' })).toBe('apuntes');
  });
});

describe('downloadName', () => {
  it('usa el nombre visible, con su extension y sin caracteres de ruta', () => {
    expect(downloadName({ display_name: 'Tema 1: oferta/demanda', mime_type: 'application/pdf' })).toBe('Tema 1 oferta demanda.pdf');
    expect(downloadName({ display_name: 'Guía.pdf', mime_type: 'application/pdf' })).toBe('Guía.pdf');
    expect(downloadName({ display_name: '', filename: '', mime_type: 'text/plain' })).toBe('material.txt');
  });
});

describe('withDownloadName', () => {
  it('codifica el nombre una sola vez', () => {
    const url = withDownloadName('https://x.test/sign/a.pdf?token=t', 'Guía 1.pdf');
    expect(url).toBe('https://x.test/sign/a.pdf?token=t&download=Gu%C3%ADa%201.pdf');
    expect(new URL(url).searchParams.get('download')).toBe('Guía 1.pdf');
    expect(withDownloadName('https://x.test/a', 'b.txt')).toBe('https://x.test/a?download=b.txt');
  });
});

describe('visibleToStudent', () => {
  it('un archivo que la IA no pudo leer igual se puede descargar; una subida a medias no', () => {
    expect(visibleToStudent({ processing_status: 'completed' })).toBe(true);
    expect(visibleToStudent({ processing_status: 'failed', storage_path: 'c/x' })).toBe(true);
    expect(visibleToStudent({ processing_status: 'pending', storage_path: 'c/x' })).toBe(false);
    expect(visibleToStudent({ processing_status: 'failed', external_url: 'https://example.org' })).toBe(false);
    expect(visibleToStudent({ processing_status: 'failed', external_url: `https://youtu.be/${ID}` })).toBe(true);
  });
});
