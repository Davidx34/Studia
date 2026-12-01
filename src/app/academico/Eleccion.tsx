'use client';

// Selectores compartidos de curso, asignatura y periodo.
import { useState } from 'react';
import { nombreGrupo } from '@/lib/academico/notas';
import type { Asignacion, Institucion, Periodo } from '@/lib/academico/datos';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-base text-fg';

export function useEleccion(institucion: Institucion) {
  const grupos = Array.from(new Set(institucion.asignaciones.map((a) => nombreGrupo(a.grado, a.letra))));
  const [grupo, setGrupo] = useState(grupos[0] ?? '');
  const [asignatura, setAsignatura] = useState('');
  const [periodoId, setPeriodoId] = useState(() => (institucion.periodos.find((p) => !p.cerrado) ?? institucion.periodos[0])?.id ?? '');
  const delGrupo = institucion.asignaciones.filter((a) => nombreGrupo(a.grado, a.letra) === grupo);
  const asignacion: Asignacion | undefined = delGrupo.find((a) => a.asignatura === asignatura) ?? delGrupo[0];
  const periodo: Periodo | undefined = institucion.periodos.find((p) => p.id === periodoId) ?? institucion.periodos[0];
  return { grupos, grupo, setGrupo, delGrupo, asignacion, setAsignatura, periodo, setPeriodoId, periodos: institucion.periodos };
}

export function Selectores({ eleccion, conAsignatura = true }: { eleccion: ReturnType<typeof useEleccion>; conAsignatura?: boolean }) {
  const { grupos, grupo, setGrupo, delGrupo, asignacion, setAsignatura, periodo, setPeriodoId, periodos } = eleccion;
  return (
    <div className={`grid gap-3 print:hidden ${conAsignatura ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
      <label className="text-sm text-fg-muted">
        Curso
        <select className={CAMPO} value={grupo} onChange={(e) => setGrupo(e.target.value)}>
          {grupos.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      {conAsignatura && (
        <label className="text-sm text-fg-muted">
          Asignatura
          <select className={CAMPO} value={asignacion?.asignatura ?? ''} onChange={(e) => setAsignatura(e.target.value)}>
            {delGrupo.map((a) => (
              <option key={a.id}>{a.asignatura}</option>
            ))}
          </select>
        </label>
      )}
      <label className="text-sm text-fg-muted">
        Periodo
        <select className={CAMPO} value={periodo?.id ?? ''} onChange={(e) => setPeriodoId(e.target.value)}>
          {periodos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
              {p.cerrado ? ' (cerrado)' : ''}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
