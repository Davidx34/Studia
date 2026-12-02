'use client';

// Comunicados a las familias de un curso (con autorizacion opcional) y citaciones del docente a un estudiante.
import { useCallback, useEffect, useState } from 'react';
import { fechaCorta, hoyColombia } from '@/lib/academico/asistencia';
import { cargarComunicados, citacionesCurso, citarDocente, type CitacionCurso, mensajePermisos, publicarComunicado, resumenAutorizacion, retirarComunicado, type Comunicados } from '@/lib/academico/permisos';
import { Selectores, useEleccion } from '../Eleccion';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';
const PRINCIPAL = 'min-h-[44px] rounded-xl bg-primary px-5 text-sm font-bold text-on-primary';

export default function ComunicadosPage() {
  const { institucion } = useColegio();
  const eleccion = useEleccion(institucion);
  const { asignacion } = eleccion;
  if (!asignacion) return <p className="rounded-xl border border-line bg-surface p-6 text-center">Todavía no tienes cursos asignados.</p>;
  return (
    <>
      <h1 className="text-2xl font-bold">Comunicados y citaciones del curso</h1>
      <Selectores eleccion={eleccion} />
      <Contenido key={asignacion.id} asignacion={asignacion.id} />
    </>
  );
}

function Contenido({ asignacion }: { asignacion: string }) {
  const [d, setD] = useState<Comunicados | null>(null);
  const [aviso, setAviso] = useState('');
  const [citas, setCitas] = useState<CitacionCurso[]>([]);
  const cargarCitas = useCallback(() => {
    citacionesCurso(asignacion).then(setCitas).catch(() => setCitas([]));
  }, [asignacion]);
  useEffect(cargarCitas, [cargarCitas]);
  const [f, setF] = useState({ titulo: '', cuerpo: '', requiere_autorizacion: false, fecha_limite: '', para_estudiantes: true });
  const [cita, setCita] = useState({ estudiante: '', motivo: '', fecha: '' });

  const cargar = useCallback(() => {
    cargarComunicados(asignacion).then(setD).catch((e) => setAviso(mensajePermisos(e)));
  }, [asignacion]);
  useEffect(cargar, [cargar]);

  if (!d) return <p role="status" className="text-fg-muted">{aviso || 'Cargando…'}</p>;
  const intentar = async (accion: () => Promise<unknown>, listo: string, despues?: () => void) => {
    try {
      await accion();
      await cargarComunicados(asignacion).then(setD);
      setAviso(listo);
      despues?.();
    } catch (e) {
      setAviso(mensajePermisos(e));
    }
  };

  return (
    <div className="space-y-4">
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>
      {d.puede_publicar ? (
        <>
          <form
            className={CAJA}
            onSubmit={(e) => {
              e.preventDefault();
              void intentar(() => publicarComunicado(asignacion, f), 'Comunicado publicado.', () => setF({ ...f, titulo: '', cuerpo: '' }));
            }}
          >
            <h2 className="font-bold text-cat1">Nuevo comunicado a las familias</h2>
            <label className="block text-sm text-fg-muted">
              Título
              <input className={CAMPO} required minLength={3} maxLength={120} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} />
            </label>
            <label className="block text-sm text-fg-muted">
              Mensaje
              <textarea className={`${CAMPO} min-h-[6rem] py-2`} maxLength={3000} value={f.cuerpo} onChange={(e) => setF({ ...f, cuerpo: e.target.value })} />
            </label>
            <label className="flex min-h-[44px] items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={f.requiere_autorizacion} onChange={(e) => setF({ ...f, requiere_autorizacion: e.target.checked })} />
              Pide autorización (sí / no) a cada acudiente
            </label>
            {f.requiere_autorizacion && (
              <label className="block text-sm text-fg-muted">
                Responder hasta (opcional)
                <input type="date" className={CAMPO} min={hoyColombia()} value={f.fecha_limite} onChange={(e) => setF({ ...f, fecha_limite: e.target.value })} />
              </label>
            )}
            <label className="flex min-h-[44px] items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={f.para_estudiantes} onChange={(e) => setF({ ...f, para_estudiantes: e.target.checked })} />
              Que los estudiantes también lo vean
            </label>
            <button type="submit" className={PRINCIPAL}>
              Publicar
            </button>
          </form>

          <form
            className={CAJA}
            onSubmit={(e) => {
              e.preventDefault();
              void intentar(() => citarDocente(asignacion, cita.estudiante, cita.motivo, cita.fecha ? new Date(cita.fecha).toISOString() : null), 'Citación enviada a la familia.', () => { setCita({ estudiante: '', motivo: '', fecha: '' }); cargarCitas(); });
            }}
          >
            <h2 className="font-bold text-cat2">Citar al acudiente de un estudiante</h2>
            <label className="block text-sm text-fg-muted">
              Estudiante
              <select className={CAMPO} required value={cita.estudiante} onChange={(e) => setCita({ ...cita, estudiante: e.target.value })}>
                <option value="">Elige…</option>
                {d.estudiantes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-fg-muted">
              Motivo
              <input className={CAMPO} required minLength={5} maxLength={500} value={cita.motivo} onChange={(e) => setCita({ ...cita, motivo: e.target.value })} />
            </label>
            <label className="block text-sm text-fg-muted">
              Fecha y hora (opcional)
              <input type="datetime-local" className={CAMPO} value={cita.fecha} onChange={(e) => setCita({ ...cita, fecha: e.target.value })} />
            </label>
            <button type="submit" className={PRINCIPAL}>
              Enviar citación
            </button>
          </form>
        </>
      ) : (
        <p className={`${CAJA} text-sm text-fg-muted`}>Puedes ver los comunicados de este curso, pero solo el docente o la coordinación de su área publican.</p>
      )}

      {citas.length > 0 && (
        <section className={CAJA}>
          <h2 className="font-bold text-cat4">Citaciones y respuesta de la familia</h2>
          <ul className="divide-y divide-line text-sm">
            {citas.map((c) => (
              <li key={c.id} className="flex flex-wrap gap-2 py-2">
                <span className="mr-auto">
                  <strong>{c.estudiante}</strong> · {c.motivo}
                  {c.fecha_cita && ` · ${new Date(c.fecha_cita).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}`}
                </span>
                <span className={c.confirmacion === 'asistire' ? 'text-success' : c.confirmacion === 'no_puedo' ? 'text-danger' : 'text-fg-muted'}>
                  {c.confirmacion === 'asistire' ? 'Asistirá' : c.confirmacion === 'no_puedo' ? 'No puede asistir' : 'Sin responder'}
                </span>
                {c.nota && <span className="w-full text-fg-muted">{c.nota}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-bold">Comunicados de este curso</h2>
        {d.comunicados.length === 0 && <p className={`${CAJA} text-sm text-fg-muted`}>Todavía no hay comunicados.</p>}
        {d.comunicados.map((c) => {
          const r = resumenAutorizacion(d.estudiantes.length, c.respuestas);
          return (
            <article key={c.id} className={CAJA}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="mr-auto font-semibold">{c.titulo}</p>
                <span className="text-xs text-fg-muted">{fechaCorta(c.en.slice(0, 10))}{!c.para_estudiantes && ' · solo familias'}</span>
                {d.puede_publicar && (
                  <button type="button" className="min-h-[44px] rounded-xl border border-line-strong px-3 text-sm" onClick={() => window.confirm('¿Retirar este comunicado?') && void intentar(() => retirarComunicado(c.id), 'Comunicado retirado.')}>
                    Retirar
                  </button>
                )}
              </div>
              {c.cuerpo && <p className="whitespace-pre-line text-sm">{c.cuerpo}</p>}
              {c.requiere_autorizacion && (
                <details className="text-sm">
                  <summary className="min-h-[44px] cursor-pointer py-2 font-semibold">
                    <span className="text-success">{r.si} sí</span> · <span className="text-danger">{r.no} no</span> · <span className="text-fg-muted">{r.faltan} sin responder</span>
                    {c.fecha_limite && <span className="font-normal text-fg-muted"> · hasta {fechaCorta(c.fecha_limite)}</span>}
                  </summary>
                  <ul className="divide-y divide-line">
                    {c.respuestas.map((x) => (
                      <li key={x.estudiante} className="flex flex-wrap gap-2 py-1">
                        <span className="mr-auto">{x.estudiante}</span>
                        <span className={x.acepta ? 'text-success' : 'text-danger'}>{x.acepta ? 'Sí' : 'No'}</span>
                        {x.nota && <span className="w-full text-fg-muted">{x.nota}</span>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
