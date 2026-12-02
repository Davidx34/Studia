'use client';

// Avisos del colegio y agenda de eventos.
import { useCallback, useEffect, useState } from 'react';
import { cargarAvisos, mensajeComunicacion, publicarAviso, retirarAviso, separar, type Aviso } from '@/lib/academico/comunicacion';
import { hoyColombia, fechaCorta } from '@/lib/academico/asistencia';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';

export default function AvisosPage() {
  const { institucion } = useColegio();
  const [datos, setDatos] = useState<{ puede_publicar: boolean; avisos: Aviso[] } | null>(null);
  const [aviso, setAviso] = useState('');
  const [f, setF] = useState({ titulo: '', cuerpo: '', audiencia: 'todos', fecha_evento: '' });

  const cargar = useCallback(async () => {
    try {
      setDatos(await cargarAvisos(institucion.id));
    } catch {
      setAviso('No se pudieron cargar los avisos. Revisa tu conexión.');
    }
  }, [institucion.id]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!datos) return <p role="status" className="text-fg-muted">{aviso || 'Cargando…'}</p>;
  const hoy = hoyColombia();
  const { agenda, noticias } = separar(datos.avisos, hoy);

  const tarjeta = (a: Aviso) => (
    <li key={a.id} className="rounded-2xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto font-semibold">{a.titulo}</p>
        {a.fecha_evento && <span className="rounded-lg bg-cat3/15 px-2 py-1 text-xs font-bold text-cat3">{fechaCorta(a.fecha_evento)}</span>}
        {a.audiencia === 'estudiantes' && <span className="rounded-lg bg-cat4/15 px-2 py-1 text-xs text-cat4">Para estudiantes</span>}
        {a.audiencia === 'familias' && <span className="rounded-lg bg-cat6/15 px-2 py-1 text-xs text-cat6">Para familias</span>}
        {a.audiencia === 'directivos' && <span className="rounded-lg bg-cat5/15 px-2 py-1 text-xs text-cat5">Solo directivos</span>}
        {datos.puede_publicar && (
          <button
            type="button"
            className="min-h-[44px] rounded-xl border border-line-strong px-3 text-sm"
            onClick={() => window.confirm('¿Retirar este aviso?') && void retirarAviso(a.id).then(cargar).catch((e) => setAviso(mensajeComunicacion(e)))}
          >
            Retirar
          </button>
        )}
      </div>
      {a.cuerpo && <p className="mt-1 whitespace-pre-wrap text-sm">{a.cuerpo}</p>}
      <p className="mt-1 text-xs text-fg-muted">{a.quien ?? 'Sin nombre'} · {new Date(a.publicado_en).toLocaleDateString('es-CO', { dateStyle: 'medium' })}</p>
    </li>
  );

  return (
    <>
      <h1 className="text-2xl font-bold">Avisos y agenda</h1>
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>
      {datos.puede_publicar && (
        <form
          className="space-y-3 rounded-2xl border border-cat1 bg-surface p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (f.titulo.trim().length < 3) return setAviso('Escribe el título del aviso.');
            try {
              await publicarAviso(institucion.id, f);
              setF({ titulo: '', cuerpo: '', audiencia: 'todos', fecha_evento: '' });
              setAviso('Aviso publicado.');
              await cargar();
            } catch (err) {
              setAviso(mensajeComunicacion(err));
            }
          }}
        >
          <h2 className="font-bold">Publicar un aviso</h2>
          <label className="block text-sm text-fg-muted">
            Título
            <input className={CAMPO} maxLength={120} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} />
          </label>
          <label className="block text-sm text-fg-muted">
            Detalle (opcional)
            <textarea className={`${CAMPO} py-2`} rows={3} maxLength={3000} value={f.cuerpo} onChange={(e) => setF({ ...f, cuerpo: e.target.value })} />
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm text-fg-muted">
              Fecha del evento (si es uno)
              <input type="date" className={CAMPO} value={f.fecha_evento} onChange={(e) => setF({ ...f, fecha_evento: e.target.value })} />
            </label>
            <label className="text-sm text-fg-muted">
              Para
              <select className={CAMPO} value={f.audiencia} onChange={(e) => setF({ ...f, audiencia: e.target.value })}>
                <option value="todos">Todo el personal</option>
                <option value="directivos">Solo directivos y secretaría</option>
                <option value="familias">Familias (portal de acudientes)</option>
                <option value="estudiantes">Estudiantes (portal del estudiante)</option>
              </select>
            </label>
            <button type="submit" className="min-h-[44px] rounded-xl bg-primary px-5 text-sm font-bold text-on-primary">
              Publicar
            </button>
          </div>
        </form>
      )}
      {agenda.length > 0 && (
        <section>
          <h2 className="mb-2 font-bold text-cat3">Próximos eventos</h2>
          <ul className="space-y-2">{agenda.map(tarjeta)}</ul>
        </section>
      )}
      <section>
        <h2 className="mb-2 font-bold text-cat1">Avisos</h2>
        {noticias.length === 0 ? <p className="rounded-xl border border-line bg-surface p-6 text-center">No hay avisos.</p> : <ul className="space-y-2">{noticias.map(tarjeta)}</ul>}
      </section>
    </>
  );
}
