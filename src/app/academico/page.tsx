'use client';

// Inicio del SOI: un tablero segun quien entra. Rectoria, coordinacion y secretaria ven el colegio (su alcance); el docente, sus cursos.
import { useState } from 'react';
import Link from 'next/link';
import { promedio } from '@/lib/academico/reporteGrafico';
import { Docente } from './_inicio/Docente';
import { Direccion } from './_inicio/Direccion';
import { useNotas } from './_inicio/Comunes';
import { useColegio } from './Marco';
import { useResumen } from './useResumen';

export default function InicioAcademico() {
  const { institucion, niveles } = useColegio();
  const periodos = institucion.periodos;
  const [id, setId] = useState(() => (periodos.find((p) => !p.cerrado) ?? periodos[periodos.length - 1]).id);
  const i = Math.max(0, periodos.findIndex((p) => p.id === id));
  const periodo = periodos[i];
  const anterior = periodos[i - 1]?.id ?? null;
  const direccion = institucion.roles.some((r) => r === 'rector' || r === 'coordinador' || r === 'secretaria');
  const { filas, fallo } = useResumen(institucion.id, periodo.id);
  const { notas, antes, fallo: falloNotas } = useNotas(institucion.id, periodo.id, anterior);

  // La tendencia usa lo que ya se cargo: el periodo elegido y el anterior.
  const serie = [
    ...(anterior ? [{ etiqueta: periodos[i - 1].nombre, v: promedio(antes) }] : []),
    { etiqueta: periodo.nombre, v: promedio(notas ?? []) },
  ];
  const comun = { periodo, notas: notas ?? [], antes, corte: institucion.nota_aprobacion, maximo: institucion.escala_max, serie };

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-2xl font-bold">{direccion ? 'Así va el colegio' : 'Así van tus cursos'}</h1>
        <label className="text-sm text-fg-muted">
          Periodo
          <select className="ml-2 min-h-[44px] rounded-xl border border-line bg-surface px-3 text-base text-fg" value={periodo.id} onChange={(e) => setId(e.target.value)}>
            {periodos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
                {p.cerrado ? ' (cerrado)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {fallo || falloNotas ? (
        <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm">
          No se pudieron calcular las cifras para tu cargo. Puedes seguir desde el menú o abrir los <Link href="/academico/reportes" className="underline">reportes</Link>.
        </p>
      ) : !notas || !filas ? (
        <p role="status" className="text-fg-muted">Calculando las cifras del periodo…</p>
      ) : direccion ? (
        <Direccion institucion={institucion.id} {...comun} />
      ) : (
        <Docente filas={filas} niveles={niveles} {...comun} />
      )}
    </>
  );
}
