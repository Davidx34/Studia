'use client';

// Bloques de tablas detalladas y de asistencia, recuperaciones y observador. Reciben datos ya filtrados.
import { useState } from 'react';
import { acumulado, cuadroNiveles, cursoDe, matriz, perdidasPorGrupo, sumarAsistencia, type FilaAsistencia, type FilaObservador, type FilaRecuperacion } from '@/lib/academico/reporteCompleto';
import type { Nota } from '@/lib/academico/reporteGrafico';
import type { Nivel } from '@/lib/academico/reportes';
import { coma } from './Bloques';
import { AMBAR, Apiladas, AZUL, Columnas, Dona, Evolucion, GRIS, Ranking, ROJO, VERDE, color, colorNivel } from './Graficos';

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
  return <Ranking filas={mejores.map((f, i) => ({ nombre: `${i + 1}. ${f.nombre} (${f.curso})`, valor: f.promedio, color: i === 0 ? AMBAR : i < 3 ? VERDE : AZUL }))} maximo={Math.max(100, mejores[0].promedio)} />;
}

export function Perdidas({ notas, corte, por }: { notas: readonly Nota[]; corte: number; por: (x: Nota) => string }) {
  const grupos = perdidasPorGrupo(notas, corte, por);
  const colores = [VERDE, AZUL, AMBAR, ROJO];
  return (
    <div className="space-y-4">
      <Apiladas partes={['Ninguna', '1', '2', '3 o más'].map((nombre, i) => ({ nombre, color: colores[i] }))} filas={grupos.map((g) => ({ nombre: g.clave, valores: g.cuentas }))} />
      <Tabla cabeza={['Grupo', 'Ninguna', '1', '2', '3 o más', 'Estudiantes']} filas={grupos.map((g) => [g.clave, ...g.cuentas.map((c) => `${c} (${Math.round((100 * c) / g.total)} %)`), g.total])} />
    </div>
  );
}

export function Acumulado({ serie, corte }: { serie: readonly { etiqueta: string; notas: readonly Nota[] }[]; corte: number }) {
  const filas = acumulado(serie);
  return (
    <div className="space-y-4">
      <Evolucion corte={corte} filas={filas.map((f, i) => ({ nombre: f.asignatura, valores: f.valores, color: color(i % 8) }))} />
      <Tabla cabeza={['Asignatura', ...serie.map((s) => s.etiqueta), 'Acumulado']} filas={filas.map((f) => [f.asignatura, ...f.valores.map((v) => nota(v, corte)), nota(f.promedio, corte)])} />
    </div>
  );
}

export function Desempeno({ notas, corte, niveles }: { notas: readonly Nota[]; corte: number; niveles: readonly Nivel[] }) {
  const c = cuadroNiveles(notas, corte, niveles);
  return (
    <div className="space-y-4">
      <Apiladas partes={c.nombres.map((nombre, i) => ({ nombre, color: colorNivel(i, c.nombres.length) }))} filas={c.filas.map((f) => ({ nombre: f.clave, valores: f.cuentas }))} />
      <Tabla cabeza={['Asignatura', ...c.nombres, 'Total', 'Promedio']} filas={c.filas.map((f) => [f.clave, ...f.cuentas.map((n) => `${n} (${Math.round((100 * n) / f.total)} %)`), f.total, nota(f.promedio, corte)])} />
    </div>
  );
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
      <div className="grid items-center gap-4 lg:grid-cols-2 print:grid-cols-2">
        <Dona
          titulo={`Registros de asistencia (${total.justificadas} justificadas)`}
          centro={`${coma(total.asistencia)} %`}
          pie="asistencia"
          partes={[
            { nombre: 'Presente', color: VERDE, valor: total.clases - total.faltas - total.retardos - total.evasiones },
            { nombre: 'Retardo', color: AMBAR, valor: total.retardos },
            { nombre: 'Falta', color: ROJO, valor: total.faltas },
            { nombre: 'Evasión', color: color(6), valor: total.evasiones },
          ]}
        />
        <Ranking sufijo=" %" maximo={100} filas={grupos.map((g) => ({ nombre: g.clave, valor: g.asistencia ?? 0, color: (g.asistencia ?? 0) >= 95 ? VERDE : (g.asistencia ?? 0) >= 85 ? AMBAR : ROJO }))} />
      </div>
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
      <Apiladas
        partes={[{ nombre: 'Aprobaron', color: VERDE }, { nombre: 'No aprobaron', color: ROJO }, { nombre: 'Sin nota', color: GRIS }]}
        filas={asignaturas.map((a) => {
          const f = filas.filter((x) => x.asignatura === a);
          return { nombre: a, valores: [f.filter(aprueba).length, f.filter((x) => x.valor !== null && !aprueba(x)).length, f.filter((x) => x.valor === null).length] };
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
      <div className="grid items-center gap-4 lg:grid-cols-2 print:grid-cols-2">
        <Dona titulo="Casos por tipo" pie="casos" partes={[1, 2, 3].map((n) => ({ nombre: TIPO[n], color: [AZUL, AMBAR, ROJO][n - 1], valor: casos.filter((c) => c.nivel === n).length }))} />
        <Columnas partes={[{ nombre: 'Casos', color: color(6) }]} filas={casosPorCurso.map(([nombre, v]) => ({ nombre, valores: [v] }))} />
      </div>
      <Ranking filas={contar(casos.flatMap((c) => c.faltas)).slice(0, 8).map(([nombre, valor], i) => ({ nombre, valor, color: color(i) }))} maximo={Math.max(1, ...contar(casos.flatMap((c) => c.faltas)).map(([, v]) => v))} />
      <Tabla tope={15} cabeza={['Estudiante', 'Curso', 'Observaciones']} filas={estudiantes.map(([k, c]) => [...k.split('|'), c])} />
    </div>
  );
}
