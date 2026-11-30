// Como ve el estudiante cada material. Puro y sin red: la pantalla decide con esto que mostrar y que dejar descargar.

export type ViewerKind = 'video' | 'pdf' | 'documento' | 'texto' | 'enlace' | 'apuntes';

export interface ViewerMaterial {
  source_type?: string | null;
  mime_type?: string | null;
  storage_path?: string | null;
  external_url?: string | null;
  display_name?: string | null;
  filename?: string | null;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** Identificador de un video de YouTube, o null. Solo dominios de YouTube (no «youtube.com.otro-sitio.com»). */
export function youtubeId(url: string | null | undefined): string | null {
  let u: URL;
  try {
    u = new URL(String(url ?? '').trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1] ?? null;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = u.pathname.split('/');
    id = u.pathname === '/watch' ? u.searchParams.get('v') : ['embed', 'shorts', 'live', 'v'].includes(parts[1]) ? parts[2] ?? null : null;
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

/** Reproductor sin cookies de seguimiento. Solo se llama con un id ya validado. */
export const youtubeEmbedUrl = (id: string): string => `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
export const youtubeThumbnail = (id: string): string => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** Un enlace del profesor solo se abre si es http(s): nunca «javascript:» ni «data:». */
export function safeExternalUrl(url: string | null | undefined): string | null {
  try {
    const u = new URL(String(url ?? '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function viewerKind(m: ViewerMaterial): ViewerKind {
  if (m.source_type === 'notebooklm') return 'apuntes';
  if (youtubeId(m.external_url)) return 'video';
  if (!m.storage_path) return 'enlace';
  if (m.mime_type === 'application/pdf') return 'pdf';
  if (m.mime_type === 'text/plain' || m.mime_type === 'text/markdown') return 'texto';
  return 'documento';
}

export const KIND_LABEL: Record<ViewerKind, string> = {
  video: 'Video',
  pdf: 'PDF',
  documento: 'Documento',
  texto: 'Texto',
  enlace: 'Enlace',
  apuntes: 'Apuntes',
};

const EXTENSION: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-excel': 'xls',
  'text/markdown': 'md',
  'text/plain': 'txt',
};

/** Nombre con el que se descarga: el que ve el estudiante, sin caracteres problematicos y con su extension. */
export function downloadName(m: ViewerMaterial): string {
  const ext = EXTENSION[m.mime_type ?? ''] ?? (m.storage_path?.split('.').pop() || 'archivo');
  const base =
    (m.display_name || m.filename || 'material')
      .replace(new RegExp(`\\.${ext}$`, 'i'), '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || 'material';
  return `${base}.${ext}`;
}

// La opcion `download` de supabase-js codifica el nombre DOS veces (una tilde bajaba como «%C3%AD»): el parametro se agrega aparte, codificado una sola vez.
export const withDownloadName = (signedUrl: string, name: string): string => `${signedUrl}${signedUrl.includes('?') ? '&' : '?'}download=${encodeURIComponent(name)}`;

/** Que se le muestra al estudiante: lo ya procesado y, ademas, todo archivo o video que pueda ver aunque la IA no haya podido leerlo. */
export function visibleToStudent(m: ViewerMaterial & { processing_status?: string | null }): boolean {
  if (m.processing_status === 'completed') return true;
  if (m.processing_status === 'pending') return false;
  return !!m.storage_path || !!youtubeId(m.external_url);
}
