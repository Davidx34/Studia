'use client';

// Bloques de tablas detalladas y de asistencia, recuperaciones y observador. Reciben datos ya filtrados.
import { useState } from 'react';
import { acumulado, cuadroNiveles, cursoDe, matriz, perdidasPorGrupo, sumarAsistencia, type FilaAsistencia, type FilaObservador, type FilaRecuperacion } from '@/lib/academico/reporteCompleto';
import type { Nota } from '@/lib/academico/reporteGrafico';
import type { Nivel } from '@/lib/academico/reportes';
import { coma } from './Bloques';

const TH = 'p-1.5 text-left font-semibold text-fg-muted';
const TD = 'border-t border-line p-1.5 tabular-nums';

/** Con `tope`, en pantalla se muestran las primeras filas; al imprimir salen todas. */
function Tabla({ cabeza, filas, tope }: { cabeza: string[]; filas: React.ReactNode[][]; tope?: number }) {
  const [todas, setTodas] = useState(false);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr>
            {cabeza.map((c) => (
              <th key={c} scope="col" className={TH}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={i} className={tope && !todas && i >= tope ? 'hidden print:table-row' : undefined}>
              {f.map((v, j) => (
                <td key={j} className={TD}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {tope && filas.length > tope && (
        <button type="button" onClick={() => setTodas((t) => !t)} className="mt-2 text-sm text-primary-text underline underline-offset-2 print:hidden">
          {todas ? 'Ver menos' : `Ver las ${filas.length} filas (al imprimir salen todas)`}
        </button>
      )}
    </div>
  );
}

const nota = (v: number | null | undefined, corte: number) => (v === null || v === undefined ? '—' : <span className={v < corte ? 'font-bold text-danger' : ''}>{coma(v)}</span>);
const vacio = (texto: string) => <p className="text-sm text-fg-muted">{texto}</p>;

export function Consolidado({ notas, corte, soloPierden }: { notas: readonly Nota[]; corte: number; soloPierden: boolean }) {
  const asignaturas = Array.from(new Set(notas.map((x) => x.asignatura)));
  const filas = matriz(notas, corte).filter((f) => !soloPierden || f.perdidas > 0);
  if (!filas.length) return vacio('Nadie pierde asignaturas con estos filtros.');
  return <Tabla tope={45} cabeza={['Puesto', 'Estudiante', 'Curso', ...asignaturas, 'Promedio', 'Perdidas']} filas={filas.map((f) => [f.puesto, f.nombre, f.curso, ...asignaturas.map((a) => nota(f.notas[a], corte)), nota(f.promedio, corte), f.perdidas])} />;
}

export function CuadroHonor({ notas, corte }: { notas: readonly Nota[]; corte: number }) {
  const mejores = matriz(notas, corte).filter((f) => f.perdidas === 0).sort((a, b) => b.promedio - a.promedio).slice(0, 10);
  if (!mejores.length) return vacio('No hay estudiantes sin asignaturas perdidas.');
  return <Tabla cabeza={['#', 'Estudiante', 'Curso', 'Promedio']} filas={mejores.map((f, i) => [i + 1, f.nombre, f.curso, coma(f.promedio)])} />;
}

export function Perdidas({ notas, corte, por }: { notas: readonly Nota[]; corte: number; por: (x: Nota) => string }) {
  return <Tabla cabeza={['Grupo', 'Ninguna', '1', '2', '3 o más', 'Estudiantes']} filas={perdidasPorGrupo(notas, corte, por).map((g) => [g.clave, ...g.cuentas.map((c) => `${c} (${Math.round((100 * c) / g.total)} %)`), g.total])} />;
}

export function Acumulado({ serie, corte }: { serie: readonly { etiqueta: string; notas: readonly Nota[] }[]; corte: number }) {
  return <Tabla cabeza={['Asignatura', ...serie.map((s) => s.etiqueta), 'Acumulado']} filas={acumulado(serie).map((f) => [f.asignatura, ...f.valores.map((v) => nota(v, corte)), nota(f.promedio, corte)])} />;
}

export function Desempeno({ notas, corte, niveles }: { notas: readonly Nota[]; corte: number; niveles: readonly Nivel[] }) {
  const c = cuadroNiveles(notas, corte, niveles);
  return <Tabla cabeza={['Asignatura', ...c.nombres, 'Total', 'Promedio']} filas={c.filas.map((f) => [f.clave, ...f.cuentas.map((n) => `${n} (${Math.round((100 * n) / f.total)} %)`), f.total, nota(f.promedio, corte)])} />;
}

export function Asistencia({ filas, porCurso }: { filas: readonly FilaAsistencia[]; porCurso: boolean }) {
  if (!filas.length) return vacio('No hay asistencia registrada en esas fechas.');
  const grupos = sumarAsistencia(filas, (x) => (porCurso ? cursoDe(x) : `${x.grado}.º`));
  const total = sumarAsistencia(filas, () => 'todo')[0];
  const quienes = sumarAsistencia(filas, (x) => `${x.nombre}|${cursoDe(x)}`)
    .filter((x) => x.faltas + x.evasiones + x.retardos > 0)
    .sort((a, b) => b.faltas + b.evasiones - (a.faltas + a.evasiones) || b.retardos - a.retardos);
  return (
    <div className="space-y-4">
      <p className="text-sm">
        <strong className="text-2xl tabular-nums">{coma(total.asistencia)} %</strong> de asistencia · {total.faltas} faltas · {total.retardos} retardos · {total.evasiones} evasiones · {total.justificadas} justificadas
      </p>
      <ul className="space-y-1.5">
        {grupos.map((g) => (
          <li key={g.clave} className="grid grid-cols-[5rem_1fr_4rem] items-center gap-2 text-sm">
            <span>{g.clave}</span>
            <span aria-hidden="true" className="h-3 rounded bg-surface-2">
              <span className="block h-3 rounded bg-primary" style={{ width: `${g.asistencia ?? 0}%` }} />
            </span>
            <span className="text-right tabular-nums">{coma(g.asistencia)} %</span>
          </li>
        ))}
      </ul>
      <Tabla
        tope={15}
        cabeza={['Estudiante', 'Curso', 'Faltas', 'Evasiones', 'Retardos', 'Justificadas', 'Asistencia']}
        filas={quienes.map((x) => [...x.clave.split('|'), x.faltas, x.evasiones, x.retardos, x.justificadas, `${coma(x.asistencia)} %`])}
      />
    </div>
  );
}

export function Recuperaciones({ filas, corte }: { filas: readonly FilaRecuperacion[]; corte: number }) {
  if (!filas.length) return vacio('No hay recuperaciones registradas en el periodo.');
  const aprueba = (f: FilaRecuperacion) => f.valor !== null && f.valor >= corte;
  const asignaturas = Array.from(new Set(filas.map((f) => f.asignatura))).sort((a, b) => a.localeCompare(b, 'es'));
  return (
    <div className="space-y-4">
      <Tabla
        cabeza={['Asignatura', 'En recuperación', 'Aprobaron', 'No aprobaron', 'Sin nota']}
        filas={asignaturas.map((a) => {
          const f = filas.filter((x) => x.asignatura === a);
          return [a, f.length, f.filter(aprueba).length, f.filter((x) => x.valor !== null && !aprueba(x)).length, f.filter((x) => x.valor === null).length];
        })}
      />
      <Tabla tope={15} cabeza={['Estudiante', 'Curso', 'Asignatura', 'Nota de recuperación']} filas={filas.map((f) => [f.nombre, cursoDe(f), f.asignatura, nota(f.valor, corte)])} />
    </div>
  );
}

const TIPO = ['', 'Tipo I', 'Tipo II', 'Tipo III'];

export function Observador({ filas }: { filas: readonly FilaObservador[] }) {
  if (!filas.length) return vacio('No hay observaciones en esas fechas.');
  // Un caso puede tener varios estudiantes: se cuenta una sola vez.
  const casos = Array.from(new Map(filas.map((f) => [f.caso, f])).values());
  const contar = (claves: string[]) => Array.from(claves.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>())).sort((a, b) => b[1] - a[1]);
  const casosPorCurso = contar(Array.from(new Set(filas.map((f) => `${f.caso}|${cursoDe(f)}`)), (k) => k.split('|')[1]));
  const estudiantes = contar(filas.map((f) => `${f.nombre}|${cursoDe(f)}`));
  return (
    <div className="space-y-4">
      <p className="text-sm">
        <strong className="text-2xl tabular-nums">{casos.length}</strong> casos · {[1, 2, 3].map((n) => `${TIPO[n]}: ${casos.filter((c) => c.nivel === n).length}`).join(' · ')} · {casos.filter((c) => c.estado !== 'cerrada').length} sin cerrar
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Tabla tope={10} cabeza={['Falta registrada', 'Casos']} filas={contar(casos.flatMap((c) => c.faltas))} />
        <Tabla tope={10} cabeza={['Curso', 'Casos']} filas={casosPorCurso} />
      </div>
      <Tabla tope={15} cabeza={['Estudiante', 'Curso', 'Observaciones']} filas={estudiantes.map(([k, c]) => [...k.split('|'), c])} />
    </div>
  );
}
