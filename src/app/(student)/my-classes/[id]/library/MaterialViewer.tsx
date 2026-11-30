'use client';

// El material TAL COMO ES: ver el PDF, ver el video o descargar el archivo. El texto que extrajo la IA vive aparte, en la pestana «Lectura guiada».
import { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { downloadName, withDownloadName, safeExternalUrl, viewerKind, youtubeEmbedUrl, youtubeId, KIND_LABEL, type ViewerMaterial } from '@/lib/materials/viewer';

const BUCKET = 'teaching-materials';
const BUTTON = 'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg text-sm font-semibold transition motion-reduce:transition-none';

export function MaterialViewer({ material }: { material: ViewerMaterial & { id: string; external_title?: string | null } }) {
  const supabase = createClient();
  const kind = viewerKind(material);
  const video = youtubeId(material.external_url);
  const link = safeExternalUrl(material.external_url);
  const [viewUrl, setViewUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  // El enlace firmado se pide con la sesion del estudiante (la politica de almacenamiento solo deja leer los archivos de sus clases) y vence en una hora.
  useEffect(() => {
    let alive = true;
    setViewUrl(null);
    setError('');
    if (kind !== 'pdf' || !material.storage_path) return;
    supabase.storage
      .from(BUCKET)
      .createSignedUrl(material.storage_path, 3600)
      .then(({ data, error: e }) => {
        if (!alive) return;
        if (e || !data?.signedUrl) setError('No pudimos abrir el archivo. Intenta de nuevo o avísale a tu profesor.');
        else setViewUrl(data.signedUrl);
      });
    return () => {
      alive = false;
    };
    // `supabase` se crea en cada render: no es una dependencia real.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [material.id]);

  const download = async () => {
    if (!material.storage_path) return;
    setDownloading(true);
    setError('');
    const { data, error: e } = await supabase.storage.from(BUCKET).createSignedUrl(material.storage_path, 600);
    setDownloading(false);
    if (e || !data?.signedUrl) {
      setError('No pudimos preparar la descarga. Intenta de nuevo.');
      return;
    }
    const a = document.createElement('a');
    a.href = withDownloadName(data.signedUrl, downloadName(material));
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide px-2.5 py-1 rounded-full bg-primary/15 border border-primary/30 text-primary-text">{KIND_LABEL[kind]}</span>
        <div className="flex flex-wrap gap-2 ml-auto">
          {material.storage_path && (
            <button onClick={download} disabled={downloading} className={`${BUTTON} bg-primary text-on-primary hover:brightness-110 disabled:opacity-60`}>
              {downloading ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin motion-reduce:animate-none" /> : <Download aria-hidden="true" className="w-4 h-4" />}
              Descargar
            </button>
          )}
          {viewUrl && (
            <a href={viewUrl} target="_blank" rel="noopener noreferrer" className={`${BUTTON} bg-surface-2 border border-line text-fg hover:border-line-strong`}>
              <ExternalLink aria-hidden="true" className="w-4 h-4" /> Abrir en pestaña
            </a>
          )}
          {!material.storage_path && link && (
            <a href={link} target="_blank" rel="noopener noreferrer" className={`${BUTTON} bg-surface-2 border border-line text-fg hover:border-line-strong`}>
              <ExternalLink aria-hidden="true" className="w-4 h-4" /> {video ? 'Ver en YouTube' : 'Abrir enlace'}
            </a>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {video && (
        <div className="aspect-video w-full overflow-hidden rounded-xl border border-line bg-surface-2">
          <iframe
            src={youtubeEmbedUrl(video)}
            title={material.external_title || material.display_name || 'Video de la clase'}
            className="w-full h-full"
            allow="accelerometer; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
      )}

      {kind === 'pdf' && viewUrl && (
        <>
          <iframe src={viewUrl} title={material.display_name || 'Documento'} className="hidden md:block w-full h-[65vh] rounded-xl border border-line bg-surface-2" />
          <p className="md:hidden text-sm text-fg-muted">En el celular, usa «Abrir en pestaña» para leer el PDF.</p>
        </>
      )}
      {kind === 'pdf' && !viewUrl && !error && (
        <p role="status" className="text-sm text-fg-muted">
          Abriendo el documento…
        </p>
      )}

      {(kind === 'documento' || kind === 'texto') && (
        <p className="flex items-start gap-2 text-sm text-fg-muted">
          <FileText aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" />
          Este formato no se puede mostrar aquí. Descárgalo, o léelo en «Lectura guiada».
        </p>
      )}

      {kind === 'enlace' && link && <p className="text-sm text-fg-muted break-all">{material.external_title || link}</p>}
    </div>
  );
}
