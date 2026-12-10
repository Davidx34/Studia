'use client';

// Los bloques graficos de un reporte. Reciben datos ya filtrados; no consultan nada.
import { useState } from 'react';
import { agruparPor, nivelDe, nombresNivel, pctReprobadas, porEstudiante, promedio, type Estudiante, type Nota } from '@/lib/academico/reporteGrafico';
import type { Nivel } from '@/lib/academico/reportes';
import { AMBAR, AZUL, Chispa, Dona, Leyenda, ROJO, VERDE, color, colorNivel } from './Graficos';
import { coma } from './formato';

export { coma };
const CAJA = 'rounded-2xl border border-line bg-surface p-4 break-inside-avoid';

export function Caja({ titulo, detalle, ancho = 'completo', suelto, children }: { titulo: string; detalle?: React.ReactNode; ancho?: 'completo' | 'medio'; suelto?: boolean; children: React.ReactNode }) {
  return (
    <section className={`${CAJA} min-w-0 ${ancho === 'medio' ? 'lg:col-span-6' : 'lg:col-span-12'} ${suelto ? 'print:border-0 print:p-0 [&>h2]:print:hidden' : ''}`}>
      <h2 className="mb-3 flex flex-wrap justify-between gap-2 text-sm font-semibold">
        {titulo}
        {detalle && <span className="font-normal text-fg-muted">{detalle}</span>}
      </h2>
      {children}
    </section>
  );
}

export function Indicador({ titulo, valor, antes, subirEsBueno, detalle, sufijo = '', tono = 'rgb(var(--c-primary))', serie }: { titulo: string; valor: number | null; antes?: number | null; subirEsBueno?: boolean; detalle?: string; sufijo?: string; tono?: string; serie?: (number | null)[] }) {
  const d = valor !== null && antes !== null && antes !== undefined ? Math.round((valor - antes) * 10) / 10 : null;
  return (
    <section className={`${CAJA} lg:col-span-3 print:!mr-[1%] print:!mt-3 print:inline-block print:w-[24%] print:break-inside-avoid print:align-top`} style={{ borderTop: `4px solid ${tono}` }}>
      <p className="text-sm text-fg-muted">{titulo}</p>
      <p className="text-3xl font-semibold tabular-nums">
        {coma(valor)}
        {valor !== null && sufijo}
      </p>
      {d !== null && d !== 0 ? (
        <p className={`text-xs ${d > 0 === !!subirEsBueno ? 'text-success' : 'text-danger'}`}>
          {d > 0 ? '▲' : '▼'} {coma(Math.abs(d))} vs. periodo anterior
        </p>
      ) : (
        <p className="text-xs text-fg-muted">{d === 0 ? 'Igual que el periodo anterior' : detalle}</p>
      )}
      {serie && <Chispa valores={serie} tono={tono} />}
    </section>
  );
}

/** Barras de promedio por curso o por grado, con la linea de aprobacion. Cada barra es un boton que abre el detalle. */
export function Barras({ notas, por, corte, maximo, abrir, niveles = [] }: { notas: readonly Nota[]; por: (x: Nota) => string; corte: number; maximo: number; abrir: (clave: string) => void; niveles?: readonly Nivel[] }) {
  const nombres = nombresNivel(niveles);
  const grupos = agruparPor(notas, por).map((g) => ({ clave: g.clave, v: promedio(g.notas) as number }));
  return (
    <>
      <div className="overflow-x-auto">
        <div className="flex min-w-full items-end gap-2">
          {grupos.map((g) => (
            <button key={g.clave} type="button" onClick={() => abrir(g.clave)} aria-label={`${g.clave}: promedio ${coma(g.v)}. Ver estudiantes`} title={`${g.clave}: ${coma(g.v)}. Ver estudiantes`} className="group flex min-w-[2.75rem] flex-1 cursor-pointer flex-col items-center">
              <span className="text-xs tabular-nums text-fg-muted">{coma(g.v)}</span>
              {/* La barra y la linea de aprobacion se miden sobre la misma altura. */}
              <span className="relative flex h-36 w-full items-end justify-center border-b border-line">
                <span className="w-full max-w-[3rem] rounded-t group-hover:opacity-80" style={{ height: `${(g.v / maximo) * 100}%`, background: colorNivel(nivelDe(Math.round(g.v), corte, niveles), nombres.length) }} />
                <span aria-hidden="true" className="absolute inset-x-0 border-t-2 border-dashed border-fg" style={{ bottom: `${(corte / maximo) * 100}%` }} />
              </span>
              <span className="whitespace-nowrap pt-1 text-xs text-fg-muted">{g.clave}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Leyenda partes={nombres.map((n, i) => ({ nombre: n, color: colorNivel(i, nombres.length) }))} />
        <p className="text-xs text-fg-muted">Línea punteada: {corte} para aprobar.<span className="print:hidden"> Toca una barra para ver los estudiantes.</span></p>
      </div>
    </>
  );
}

export function Tendencia({ serie }: { serie: { etiqueta: string; v: number | null }[] }) {
  const puntos = serie.map((s, i) => ({ ...s, x: serie.length === 1 ? 210 : 40 + (i * 340) / (serie.length - 1) })).filter((s): s is { etiqueta: string; v: number; x: number } => s.v !== null);
  if (puntos.length === 0) return <p className="text-sm text-fg-muted">Sin notas.</p>;
  const min = Math.floor(Math.min(...puntos.map((p) => p.v)) - 6);
  const max = Math.ceil(Math.max(...puntos.map((p) => p.v)) + 6);
  const y = (v: number) => 150 - ((v - min) / (max - min)) * 120;
  return (
    <svg viewBox="0 0 420 180" width="100%" role="img" aria-label={`Promedio por periodo: ${puntos.map((p) => `${p.etiqueta} ${coma(p.v)}`).join(', ')}`} className="text-primary">
      {[30, 90, 150].map((l) => (
        <line key={l} x1="20" x2="400" y1={l} y2={l} className="stroke-line" />
      ))}
      <polygon fill="currentColor" opacity="0.15" points={`${puntos[0].x},150 ${puntos.map((p) => `${p.x},${y(p.v)}`).join(' ')} ${puntos[puntos.length - 1].x},150`} />
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={puntos.map((p) => `${p.x},${y(p.v)}`).join(' ')} />
      {puntos.map((p) => (
        <g key={p.etiqueta}>
          <circle cx={p.x} cy={y(p.v)} r="5" fill="currentColor" />
          <text x={p.x} y={y(p.v) - 10} textAnchor="middle" className="fill-fg text-xs">{coma(p.v)}</text>
          <text x={p.x} y="174" textAnchor="middle" className="fill-fg-muted text-xs">{p.etiqueta}</text>
        </g>
      ))}
    </svg>
  );
}

/** Barra de niveles de un curso, con los mismos tonos que el resto de las graficas. */
export function Franja({ nombres, cuentas }: { nombres: readonly string[]; cuentas: readonly number[] }) {
  const todo = nombres.reduce((s, _, i) => s + (cuentas[i] ?? 0), 0);
  if (todo === 0) return <span className="block text-xs text-fg-muted">Sin notas</span>;
  const texto = nombres.map((n, i) => `${n} ${Math.round((100 * (cuentas[i] ?? 0)) / todo)} %`).join(', ');
  return (
    <span role="img" aria-label={texto} title={texto} className="flex h-3 gap-0.5 overflow-hidden rounded">
      {nombres.map((n, i) => (cuentas[i] ? <span key={n} style={{ flexGrow: cuentas[i], flexBasis: 0, background: colorNivel(i, nombres.length) }} /> : null))}
    </span>
  );
}

export function Niveles({ notas, corte, niveles }: { notas: readonly Nota[]; corte: number; niveles: readonly Nivel[] }) {
  const nombres = nombresNivel(niveles);
  return (
    <>
      <ul className="space-y-1.5">
        {agruparPor(notas, (x) => x.asignatura).map((g) => {
          const cuentas = nombres.map((_, i) => g.notas.filter((x) => nivelDe(x.n, corte, niveles) === i).length);
          const texto = nombres.map((n, i) => `${n} ${Math.round((100 * cuentas[i]) / g.notas.length)} %`).join(', ');
          return (
            <li key={g.clave} className="grid grid-cols-[8rem_1fr_3.5rem] items-center gap-2 text-sm">
              <span className="truncate" title={g.clave}>{g.clave}</span>
              <span role="img" aria-label={texto} title={texto} className="flex h-4 gap-0.5 overflow-hidden rounded">
                {cuentas.map((c, i) => (c ? <span key={nombres[i]} style={{ flexGrow: c, flexBasis: 0, background: colorNivel(i, nombres.length) }} /> : null))}
              </span>
              <span className="text-right text-xs tabular-nums text-fg-muted" title="Por debajo de la nota para aprobar">{coma(pctReprobadas(g.notas, corte))} %</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 flex flex-wrap gap-3 text-xs text-fg-muted">
        {nombres.map((n, i) => (
          <span key={n} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: colorNivel(i, nombres.length) }} />
            {n}
          </span>
        ))}
        <span>El porcentaje de la derecha es lo que va por debajo.</span>
      </p>
    </>
  );
}

/** Rojo por debajo; de la nota para aprobar hacia arriba: ambar, azul y verde cada vez mas intenso. */
const fondoCalor = (v: number, corte: number, maximo: number) => {
  if (v < corte) return { background: 'rgb(var(--c-d1) / 0.38)', fontWeight: 700 };
  const t = (v - corte) / Math.max(1, maximo - corte);
  const [tono, fuerza] = t < 0.2 ? [2, 0.32] : t < 0.35 ? [3, 0.2] : t < 0.5 ? [3, 0.34] : t < 0.7 ? [4, 0.28] : [4, 0.45];
  return { background: `rgb(var(--c-d${tono}) / ${fuerza})` };
};

export function Calor({ notas, por, corte, maximo }: { notas: readonly Nota[]; por: (x: Nota) => string; corte: number; maximo: number }) {
  const filas = agruparPor(notas, por);
  const columnas = Array.from(new Set(notas.map((x) => x.asignatura)));
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0.5 text-xs">
        <thead>
          <tr>
            <td />
            {columnas.map((c) => (
              <th key={c} scope="col" className="p-1 font-semibold text-fg-muted">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave}>
              <th scope="row" className="whitespace-nowrap p-1 text-left font-semibold">{f.clave}</th>
              {columnas.map((c) => {
                const v = promedio(f.notas.filter((x) => x.asignatura === c));
                return (
                  <td key={c} className={`rounded p-1.5 text-center tabular-nums ${v === null ? 'bg-surface-2 text-fg-muted' : ''}`} style={v === null ? undefined : fondoCalor(v, corte, maximo)}>
                    {coma(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Tabla({ notas, corte }: { notas: readonly Nota[]; corte: number }) {
  const [vista, setVista] = useState<'grado' | 'curso' | 'asignatura'>('curso');
  const por = (x: Nota) => (vista === 'grado' ? `${x.grado}.º` : vista === 'curso' ? x.curso : x.asignatura);
  return (
    <>
      <div role="group" aria-label="Comparar por" className="mb-2 flex flex-wrap gap-1 print:hidden">
        {(['grado', 'curso', 'asignatura'] as const).map((v) => (
          <button key={v} type="button" aria-pressed={v === vista} onClick={() => setVista(v)} className={`min-h-[36px] rounded-xl border px-3 text-sm ${v === vista ? 'border-primary bg-primary/10 font-semibold text-primary-text' : 'border-line text-fg-muted'}`}>
            Por {v}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-fg-muted">
              <th scope="col" className="p-2 capitalize">{vista}</th>
              <th scope="col" className="p-2 text-right">Promedio</th>
              <th scope="col" className="p-2 text-right">Definitivas</th>
              <th scope="col" className="p-2 text-right">Por debajo</th>
            </tr>
          </thead>
          <tbody>
            {agruparPor(notas, por).map((g) => (
              <tr key={g.clave} className="border-b border-line last:border-0">
                <th scope="row" className="p-2 text-left font-medium">{g.clave}</th>
                <td className="p-2 text-right tabular-nums">{coma(promedio(g.notas))}</td>
                <td className="p-2 text-right tabular-nums">{g.notas.length}</td>
                <td className="p-2 text-right tabular-nums">{coma(pctReprobadas(g.notas, corte))} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const COLUMNAS = [
  ['nombre', 'Estudiante'],
  ['curso', 'Curso'],
  ['promedio', 'Promedio'],
  ['perdidas', 'Asignaturas por debajo'],
] as const;

/** Lista ordenable. `soloRiesgo` deja quienes tienen alguna asignatura por debajo. */
export function Lista({ notas, corte, soloRiesgo, tope }: { notas: readonly Nota[]; corte: number; soloRiesgo?: boolean; tope?: number }) {
  const [orden, setOrden] = useState<{ por: keyof Estudiante; sentido: 1 | -1 }>(soloRiesgo ? { por: 'perdidas', sentido: -1 } : { por: 'promedio', sentido: 1 });
  const [todos, setTodos] = useState(false);
  const base = porEstudiante(notas, corte).filter((e) => !soloRiesgo || e.perdidas > 0);
  const filas = [...base].sort((a, b) => (a[orden.por] > b[orden.por] ? 1 : a[orden.por] < b[orden.por] ? -1 : 0) * orden.sentido);
  const visibles = tope && !todos ? filas.slice(0, tope) : filas;
  if (filas.length === 0) return <p className="text-sm text-fg-muted">Nadie por debajo con estos filtros.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-fg-muted">
            {COLUMNAS.map(([c, nombre]) => (
              <th key={c} scope="col" aria-sort={orden.por === c ? (orden.sentido === 1 ? 'ascending' : 'descending') : undefined} className="p-2">
                <button type="button" className="font-semibold" onClick={() => setOrden((o) => ({ por: c, sentido: o.por === c && o.sentido === 1 ? -1 : 1 }))}>
                  {nombre}
                  {orden.por === c ? (orden.sentido === 1 ? ' ↑' : ' ↓') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visibles.map((e) => (
            <tr key={e.id} className="border-b border-line last:border-0">
              <td className="p-2">{e.nombre}</td>
              <td className="p-2">{e.curso}</td>
              <td className={`p-2 tabular-nums ${e.promedio < corte ? 'font-semibold text-danger' : ''}`}>{coma(e.promedio)}</td>
              <td className="p-2 tabular-nums">{e.perdidas}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {tope && filas.length > tope && (
        <button type="button" onClick={() => setTodos((t) => !t)} className="mt-2 text-sm text-primary-text underline underline-offset-2 print:hidden">
          {todos ? 'Ver menos' : `Ver los ${filas.length}`}
        </button>
      )}
    </div>
  );
}

/** Reparto de las definitivas: por nivel, por asignaturas perdidas y por rango de nota. */
export function Distribucion({ notas, corte, maximo, niveles }: { notas: readonly Nota[]; corte: number; maximo: number; niveles: readonly Nivel[] }) {
  const nombres = nombresNivel(niveles);
  const estudiantes = porEstudiante(notas, corte);
  const paso = maximo / 10;
  const rangos = Array.from({ length: 10 }, (_, i) => {
    // Rangos que empiezan en multiplos del paso (50-59, 60-69): asi el color coincide con la nota para aprobar.
    const desde = Math.round(i * paso);
    const hasta = i === 9 ? maximo : Math.round((i + 1) * paso) - 1;
    return { desde, hasta, n: notas.filter((x) => x.n >= desde && x.n <= hasta).length };
  });
  const mayor = Math.max(1, ...rangos.map((r) => r.n));
  return (
    <div className="space-y-5">
      <div className="grid gap-5 md:grid-cols-2 print:grid-cols-2">
        <Dona titulo="Definitivas por nivel" pie="definitivas" partes={nombres.map((n, i) => ({ nombre: n, color: colorNivel(i, nombres.length), valor: notas.filter((x) => nivelDe(x.n, corte, niveles) === i).length }))} />
        <Dona
          titulo="Estudiantes según lo que pierden"
          pie="estudiantes"
          partes={[
            { nombre: 'Ninguna', color: VERDE, valor: estudiantes.filter((e) => e.perdidas === 0).length },
            { nombre: '1 asignatura', color: AZUL, valor: estudiantes.filter((e) => e.perdidas === 1).length },
            { nombre: '2 asignaturas', color: AMBAR, valor: estudiantes.filter((e) => e.perdidas === 2).length },
            { nombre: '3 o más', color: ROJO, valor: estudiantes.filter((e) => e.perdidas > 2).length },
          ]}
        />
      </div>
      <div>
        <p className="mb-1 text-sm font-medium">Cuántas definitivas hay en cada rango de nota</p>
        <div className="flex items-end gap-1">
          {rangos.map((r) => (
            <div key={r.desde} title={`De ${r.desde} a ${r.hasta}: ${r.n}`} className="flex min-w-0 flex-1 flex-col items-center">
              <span className="text-xs tabular-nums text-fg-muted">{r.n}</span>
              <span aria-hidden="true" className="flex h-28 w-full items-end border-b border-line">
                <span className="w-full rounded-t" style={{ height: `${(r.n / mayor) * 100}%`, background: colorNivel(nivelDe(r.desde, corte, niveles), nombres.length) }} />
              </span>
              <span className="pt-1 text-[10px] tabular-nums text-fg-muted">{r.desde}</span>
            </div>
          ))}
        </div>
        <p className="mt-1 text-xs text-fg-muted">Cada columna empieza en la nota que dice debajo; la última llega a {maximo}.</p>
      </div>
    </div>
  );
}

/** Color fijo por area (o por asignatura si no hay areas): no cambia al filtrar. */
export function tonos(asignaturas: readonly string[], areas: Record<string, string>): (asignatura: string) => string {
  const claves = Array.from(new Set(asignaturas.map((a) => areas[a] ?? a)));
  return (asignatura) => color(claves.indexOf(areas[asignatura] ?? asignatura));
}
