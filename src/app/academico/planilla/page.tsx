'use client';

// Eleccion de curso, asignatura y periodo, y su planilla. Admite ?asignacion= para llegar desde los reportes.
import { useEffect, useState } from 'react';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';
import { Planilla } from '../Planilla';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-base text-fg';
const RECUERDO = 'studia.academico.eleccion';

interface Eleccion {
  grupo?: string;
  asignatura?: string;
  periodo?: string;
}

export default function PlanillaPage() {
  const { usuario, institucion, niveles } = useColegio();
  const [eleccion, setEleccion] = useState<Eleccion | null>(null);

  useEffect(() => {
    let guardada: Eleccion = {};
    try {
      guardada = JSON.parse(localStorage.getItem(RECUERDO) || '{}') as Eleccion;
    } catch {
      // Sin almacenamiento: se empieza por el primer curso.
    }
    const consulta = new URLSearchParams(window.location.search);
    const pedida = institucion.asignaciones.find((a) => a.id === consulta.get('asignacion'));
    if (pedida) guardada = { grupo: nombreGrupo(pedida.grado, pedida.letra), asignatura: pedida.asignatura, periodo: consulta.get('periodo') ?? guardada.periodo };
    setEleccion(guardada);
  }, [institucion]);

  if (institucion.asignaciones.length === 0) return <p className="rounded-xl border border-line bg-surface p-6 text-center">Todavía no tienes cursos asignados.</p>;
  if (!eleccion) return null;

  const elegir = (cambio: Eleccion) => {
    const nueva = { ...eleccion, ...cambio };
    setEleccion(nueva);
    try {
      localStorage.setItem(RECUERDO, JSON.stringify(nueva));
    } catch {
      // Solo es una comodidad.
    }
  };

  const grupos = Array.from(new Set(institucion.asignaciones.map((a) => nombreGrupo(a.grado, a.letra))));
  const grupo = eleccion.grupo && grupos.includes(eleccion.grupo) ? eleccion.grupo : grupos[0];
  const delGrupo = institucion.asignaciones.filter((a) => nombreGrupo(a.grado, a.letra) === grupo);
  const asignacion = delGrupo.find((a) => a.asignatura === eleccion.asignatura) ?? delGrupo[0];
  const periodo = institucion.periodos.find((p) => p.id === eleccion.periodo) ?? institucion.periodos.find((p) => !p.cerrado) ?? institucion.periodos[0];

  return (
    <>
      <h1 className="sr-only">Planilla de notas</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm text-fg-muted">
          Curso
          <select className={CAMPO} value={grupo} onChange={(e) => elegir({ grupo: e.target.value })}>
            {grupos.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          Asignatura
          <select className={CAMPO} value={asignacion.asignatura} onChange={(e) => elegir({ asignatura: e.target.value })}>
            {delGrupo.map((a) => (
              <option key={a.id}>{a.asignatura}</option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          Periodo
          <select className={CAMPO} value={periodo.id} onChange={(e) => elegir({ periodo: e.target.value })}>
            {institucion.periodos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
                {p.cerrado ? ' (cerrado)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {asignacion.docente && <p className="text-sm text-fg-muted">Docente: {asignacion.docente}</p>}
      <Planilla key={`${asignacion.id}.${periodo.id}`} usuario={usuario} institucion={institucion} niveles={niveles} asignacion={asignacion.id} periodo={periodo.id} />
    </>
  );
}
