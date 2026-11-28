import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { refreshWorkerRevision, withOfflinePage } from './precache';

describe('withOfflinePage', () => {
  const build = (chunk: string) => [{ url: `/_next/static/${chunk}.js`, revision: null }, { url: '/manifest.json', revision: 'm' }];
  const revisionOf = (list: any) => list.find((e: any) => e.url === '/offline').revision;

  it('agrega la pantalla sin conexion sin quitar nada', () => {
    const out = withOfflinePage(build('a'))!;
    expect(out.slice(0, 2)).toEqual(build('a'));
    expect(out).toHaveLength(3);
    expect(revisionOf(out)).toBeTruthy();
  });
  it('la revision es estable y cambia cuando cambia la app', () => {
    expect(revisionOf(withOfflinePage(build('a')))).toBe(revisionOf(withOfflinePage(build('a'))));
    expect(revisionOf(withOfflinePage(build('b')))).not.toBe(revisionOf(withOfflinePage(build('a'))));
  });
  it('no la duplica ni inventa lista', () => {
    expect(withOfflinePage(['/offline'])).toEqual(['/offline']);
    expect(withOfflinePage(undefined)).toBeUndefined();
  });
});

describe('refreshWorkerRevision', () => {
  it('cambia la revision solo del archivo auxiliar del service worker', () => {
    const entries = [{ url: '/swe-worker-ab00d3c7d2d59769.js', revision: 'abc' }, { url: '/manifest.json', revision: 'def' }, '/offline'];
    expect(refreshWorkerRevision(entries)).toEqual([{ url: '/swe-worker-ab00d3c7d2d59769.js', revision: 'abc-r2' }, { url: '/manifest.json', revision: 'def' }, '/offline']);
  });
  it('sin manifiesto no hace nada', () => {
    expect(refreshWorkerRevision(undefined)).toBeUndefined();
  });
  it('el service worker lo aplica y deja una sola marca de inyeccion', () => {
    const sw = fs.readFileSync(path.join(process.cwd(), 'src/app/sw.ts'), 'utf8');
    expect(sw).toContain('precacheEntries: withOfflinePage(refreshWorkerRevision(self.__SW_MANIFEST)),');
    expect(sw.match(/self\.__SW_MANIFEST/g)).toHaveLength(1);
  });
});
