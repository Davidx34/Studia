'use client';

// Permisos pedidos por las familias. Coordinacion los resuelve; el docente solo ve los aprobados de sus estudiantes (sin el motivo).
import { useCallback, useEffect, useState } from 'react';
import { fechaCorta } from '@/lib/academico/asistencia';
import { cargarPermisos, mensajePermisos, NOMBRE_ESTADO_PERMISO, NOMBRE_TIPO_PERMISO, rangoFechas, resolverPermiso, TONO_PERMISO, type Permisos } from '@/lib/academico/permisos';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';

export default function PermisosPage() {
  const { institucion } = useColegio();
  const [d, setD] = useState<Permisos | null>(null);
  const [aviso, setAviso] = useState('');
  const [respuestas, setRespuestas] = useState<Record<string, string>>({});

  const cargar = useCallback(() => {
    cargarPermisos(institucion.id).then(setD).catch((e) => setAviso(mensajePermisos(e)));
  }, [institucion.id]);
  useEffect(cargar, [cargar]);

  if (!d) return <p role="status" className="text-fg-muted">{aviso || 'Cargando…'}</p>;
  const resolver = async (id: string, aprueba: boolean) => {
    try {
      await resolverPermiso(id, aprueba, respuestas[id] ?? '');
      await cargarPermisos(institucion.id).then(setD);
      setAviso(aprueba ? 'Permiso aprobado. Las novedades de esas fechas quedan justificadas.' : 'Permiso rechazado.');
    } catch (e) {
      setAviso(mensajePermisos(e));
    }
  };
  const pendientes = d.permisos.filter((p) => p.estado === 'pendiente').length;

  return (
    <>
      <h1 className="text-2xl font-bold">Permisos</h1>
      <p className="text-sm text-fg-muted">
        {d.puede_resolver ? `Solicitudes de las familias. ${pendientes} por resolver. Al aprobar, las faltas de esas fechas quedan justificadas.` : 'Permisos aprobados de tus estudiantes (o solicitudes, si las ves por tu cargo).'}
      </p>
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>
      {d.permisos.length === 0 && <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-fg-muted">No hay permisos.</p>}
      <ul className="space-y-3">
        {d.permisos.map((p) => (
          <li key={p.id} className="space-y-2 rounded-2xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto font-bold">
                {p.estudiante} <span className="text-sm font-normal text-fg-muted">· {p.grupo ?? ''}</span>
              </p>
              <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${TONO_PERMISO[p.estado]}`}>{NOMBRE_ESTADO_PERMISO[p.estado]}</span>
            </div>
            <p className="text-sm">{NOMBRE_TIPO_PERMISO[p.tipo]} · {rangoFechas(p.desde, p.hasta, fechaCorta)}</p>
            {p.motivo && <p className="text-sm text-fg-muted">{p.motivo}</p>}
            {p.respuesta && <p className="text-sm">Respuesta: {p.respuesta}</p>}
            {d.puede_resolver && p.estado === 'pendiente' && (
              <div className="space-y-2">
                <input aria-label={`Respuesta para ${p.estudiante}`} className={CAMPO} maxLength={1000} placeholder="Respuesta (obligatoria para rechazar)" value={respuestas[p.id] ?? ''} onChange={(e) => setRespuestas({ ...respuestas, [p.id]: e.target.value })} />
                <div className="flex gap-2">
                  <button type="button" className="min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary" onClick={() => void resolver(p.id, true)}>
                    Aprobar
                  </button>
                  <button type="button" className="min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium" onClick={() => void resolver(p.id, false)}>
                    Rechazar
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
