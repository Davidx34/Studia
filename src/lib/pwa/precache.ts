// Archivo auxiliar del service worker que genera @serwist/next (guarda en cache las paginas visitadas).
export const SWE_WORKER_PATH = /^\/swe-worker-[\w-]+\.js$/;

// Quienes instalaron la app sin sesion guardaron en el precache la pagina de /login EN LUGAR de este archivo (el middleware lo redirigia). Su contenido no cambia entre despliegues, asi que su revision
// tampoco y el navegador no lo volveria a pedir: se cambia la revision para obligar a descargarlo de nuevo. Subir el numero solo si hiciera falta forzarlo otra vez.
const SUFFIX = '-r2';

type Entry = string | { url: string; revision?: string | null; integrity?: string };

export const OFFLINE_URL = '/offline';

/** Huella corta (djb2) de la lista: cambia en cada despliegue, porque cambian los nombres de los archivos de la app. */
function fingerprint(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// La pantalla de respaldo sin conexion tiene que estar descargada de antemano; el service worker la declaraba pero no entraba en la lista, asi que nunca aparecia. No se agrega con
// additionalPrecacheEntries de @serwist/next porque esa opcion REEMPLAZA la busqueda de archivos de public/.
export function withOfflinePage(entries: Entry[] | undefined): Entry[] | undefined {
  if (!entries || entries.some((e) => (typeof e === 'string' ? e : e.url) === OFFLINE_URL)) return entries;
  const revision = fingerprint(entries.map((e) => (typeof e === 'string' ? e : `${e.url}:${e.revision ?? ''}`)).join('|'));
  return [...entries, { url: OFFLINE_URL, revision }];
}

export function refreshWorkerRevision<T extends Entry>(entries: T[] | undefined): T[] | undefined {
  return entries?.map((e) => (typeof e !== 'string' && SWE_WORKER_PATH.test((e as { url: string }).url) ? ({ ...(e as object), revision: `${(e as { revision?: string | null }).revision ?? ''}${SUFFIX}` } as T) : e));
}
