'use client';

// Gestiones de la familia: confirmar citaciones, responder autorizaciones, leer comunicados y pedir permisos.
import { useCallback, useEffect, useState } from 'react';
import { fechaCorta, hoyColombia } from '@/lib/academico/asistencia';
import {
  autorizar, cancelarPermiso, cargarGestiones, confirmarCitacion, mensajePermisos, NOMBRE_ESTADO_PERMISO, NOMBRE_TIPO_PERMISO, pedirPermiso, rangoFechas, TONO_PERMISO,
  type Gestiones as Datos, type TipoPermiso,
} from '@/lib/academico/permisos';
import { NOMBRE_ESTADO_CITA } from '@/lib/academico/familia';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';
const BOTON = 'min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2';
const PRINCIPAL = 'min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary';

export function Gestiones({ estudiante }: { estudiante: string }) {
  const [d, setD] = useState<Datos | null>(null);
  const [aviso, setAviso] = useState('');
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [f, setF] = useState<{ tipo: TipoPermiso; desde: string; hasta: string; motivo: string }>({ tipo: 'ausencia', desde: '', hasta: '', motivo: '' });

  const cargar = useCallback(() => {
    cargarGestiones(estudiante).then(setD).catch((e) => setAviso(mensajePermisos(e)));
  }, [estudiante]);
  useEffect(cargar, [cargar]);

  if (!d) return <p role="status" className="text-fg-muted">{aviso || 'Cargando…'}</p>;
  const intentar = async (accion: () => Promise<unknown>, listo: string) => {
    try {
      await accion();
      await cargarGestiones(estudiante).then(setD);
      setAviso(listo);
    } catch (e) {
      setAviso(mensajePermisos(e));
    }
  };
  const nota = (id: string) => notas[id] ?? '';
  const pendientes = d.citaciones.filter((c) => c.estado === 'pendiente');

  return (
    <div className="space-y-4">
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>

      <section className={CAJA}>
        <h2 className="font-bold text-cat4">Citaciones</h2>
        {d.citaciones.length === 0 && <p className="text-sm text-fg-muted">No hay citaciones.</p>}
        {d.citaciones.map((c) => (
          <article key={c.id} className="space-y-2 rounded-xl border border-line p-3">
            <p className="font-semibold">{c.motivo}</p>
            <p className="text-sm text-fg-muted">
              {NOMBRE_ESTADO_CITA[c.estado]}
              {c.fecha_cita && ` · ${new Date(c.fecha_cita).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}`}
              {c.confirmacion && ` · Respondiste: ${c.confirmacion === 'asistire' ? 'asistiré' : 'no puedo asistir'}`}
            </p>
            {pendientes.some((p) => p.id === c.id) && (
              <div className="space-y-2">
                <input aria-label="Comentario sobre la citación" className={CAMPO} maxLength={500} placeholder="Comentario (opcional): por ejemplo, propón otra hora" value={nota(c.id)} onChange={(e) => setNotas({ ...notas, [c.id]: e.target.value })} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={PRINCIPAL} onClick={() => void intentar(() => confirmarCitacion(c.id, 'asistire', nota(c.id)), 'Confirmaste tu asistencia.')}>
                    Asistiré
                  </button>
                  <button type="button" className={BOTON} onClick={() => void intentar(() => confirmarCitacion(c.id, 'no_puedo', nota(c.id)), 'Avisamos que no puedes asistir.')}>
                    No puedo asistir
                  </button>
                </div>
              </div>
            )}
          </article>
        ))}
      </section>

      <section className={CAJA}>
        <h2 className="font-bold text-cat5">Comunicados y autorizaciones</h2>
        {d.comunicados.length === 0 && <p className="text-sm text-fg-muted">No hay comunicados de los docentes.</p>}
        {d.comunicados.map((c) => (
          <article key={c.id} className="space-y-2 rounded-xl border border-line p-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto font-semibold">{c.titulo}</p>
              <span className="text-xs text-fg-muted">{c.asignatura} · {fechaCorta(c.en.slice(0, 10))}</span>
            </div>
            {c.cuerpo && <p className="whitespace-pre-line text-sm">{c.cuerpo}</p>}
            {c.requiere_autorizacion && (
              <div className="space-y-2">
                <p className="text-sm font-semibold">
                  {c.respuesta ? `Respondiste: ${c.respuesta.acepta ? 'sí autorizo' : 'no autorizo'}` : 'Necesita tu autorización'}
                  {c.fecha_limite && <span className="font-normal text-fg-muted"> · hasta {fechaCorta(c.fecha_limite)}</span>}
                </p>
                {c.abierta ? (
                  <>
                    <input aria-label="Comentario sobre la autorización" className={CAMPO} maxLength={500} placeholder="Comentario (opcional)" value={nota(c.id)} onChange={(e) => setNotas({ ...notas, [c.id]: e.target.value })} />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={PRINCIPAL} onClick={() => void intentar(() => autorizar(c.id, estudiante, true, nota(c.id)), 'Autorización enviada.')}>
                        Sí autorizo
                      </button>
                      <button type="button" className={BOTON} onClick={() => void intentar(() => autorizar(c.id, estudiante, false, nota(c.id)), 'Respuesta enviada.')}>
                        No autorizo
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-fg-muted">El plazo para responder ya venció.</p>
                )}
              </div>
            )}
          </article>
        ))}
      </section>

      <form
        className={CAJA}
        onSubmit={(e) => {
          e.preventDefault();
          void intentar(() => pedirPermiso(estudiante, { ...f, hasta: f.hasta || f.desde }), 'Permiso enviado. Coordinación lo revisará.').then(() => setF((x) => ({ ...x, motivo: '' })));
        }}
      >
        <h2 className="font-bold text-cat6">Pedir un permiso</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm text-fg-muted">
            Tipo
            <select className={CAMPO} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoPermiso })}>
              {(Object.keys(NOMBRE_TIPO_PERMISO) as TipoPermiso[]).map((t) => (
                <option key={t} value={t}>
                  {NOMBRE_TIPO_PERMISO[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-fg-muted">
            Desde
            <input type="date" required className={CAMPO} value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} />
          </label>
          <label className="text-sm text-fg-muted">
            Hasta (vacío = un día)
            <input type="date" className={CAMPO} min={f.desde || hoyColombia()} value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} />
          </label>
        </div>
        <label className="block text-sm text-fg-muted">
          Motivo
          <textarea className={`${CAMPO} min-h-[5rem] py-2`} required minLength={5} maxLength={1000} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} />
        </label>
        <button type="submit" className={PRINCIPAL}>
          Enviar permiso
        </button>
      </form>

      {d.permisos.length > 0 && (
        <section className={CAJA}>
          <h2 className="font-bold">Mis permisos</h2>
          <ul className="space-y-2">
            {d.permisos.map((p) => (
              <li key={p.id} className="rounded-xl border border-line p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="mr-auto font-semibold">
                    {NOMBRE_TIPO_PERMISO[p.tipo]} · {rangoFechas(p.desde, p.hasta, fechaCorta)}
                  </p>
                  <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${TONO_PERMISO[p.estado]}`}>{NOMBRE_ESTADO_PERMISO[p.estado]}</span>
                </div>
                <p className="text-fg-muted">{p.motivo}</p>
                {p.respuesta && <p className="mt-1">Respuesta del colegio: {p.respuesta}</p>}
                {p.estado === 'pendiente' && (
                  <button type="button" className={`${BOTON} mt-2`} onClick={() => void intentar(() => cancelarPermiso(p.id), 'Permiso cancelado.')}>
                    Cancelar solicitud
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
