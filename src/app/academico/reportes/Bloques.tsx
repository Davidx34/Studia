'use client';

// Los bloques graficos de un reporte. Reciben datos ya filtrados; no consultan nada.
import { useEffect, useRef, useState } from 'react';
import { aCsv } from '@/lib/academico/reportes';
import { agruparPor, cuartiles, nivelDe, nombresNivel, pctReprobadas, porEstudiante, promedio, type Estudiante, type Nota } from '@/lib/academico/reporteGrafico';
import type { Nivel } from '@/lib/academico/reportes';
import { AMBAR, AZUL, Chispa, Dona, Leyenda, ROJO, VERDE, color, colorNivel, useOcultas } from './Graficos';
import { Opciones, tip, useExplorar } from './Interactivo';
import { coma } from './formato';

export { coma };
const CAJA = 'rounded-2xl border border-line bg-surface p-4 break-inside-avoid';

/** Cada grafica se puede ampliar, ver como datos y descargar. Los datos salen de las fichas de sus marcas. */
export function Caja({ titulo, detalle, ancho = 'completo', suelto, children }: { titulo: string; detalle?: React.ReactNode; ancho?: 'completo' | 'medio'; suelto?: boolean; children: React.ReactNode }) {
  const cuerpo = useRef<HTMLDivElement>(null);
  const [grande, setGrande] = useState(false);
  const [datos, setDatos] = useState<string[][] | null>(null);
  const [hay, setHay] = useState(false);
  useEffect(() => setHay(!!cuerpo.current?.querySelector('[data-tip]')), [children]);
  useEffect(() => {
    if (!grande) return;
    const salir = (e: KeyboardEvent) => e.key === 'Escape' && setGrande(false);
    document.addEventListener('keydown', salir);
    return () => document.removeEventListener('keydown', salir);
  }, [grande]);
  const leer = () => Array.from(cuerpo.current?.querySelectorAll('[data-tip]') ?? []).map((m) => (m.getAttribute('data-tip') ?? '').split('|'));
  const descargar = () => {
    const enlace = document.createElement('a');
    // La marca inicial hace que Excel reconozca las tildes.
    enlace.href = URL.createObjectURL(new Blob(['\uFEFF' + aCsv(leer())], { type: 'text/csv;charset=utf-8' }));
    enlace.download = `${titulo.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, '-')}.csv`;
    enlace.click();
    URL.revokeObjectURL(enlace.href);
  };
  const BOTON = 'min-h-[28px] rounded-full border border-line px-2.5 text-xs text-fg-muted hover:bg-surface-2';
  return (
    <>
      {grande && <div aria-hidden="true" onClick={() => setGrande(false)} className="fixed inset-0 z-50 bg-black/60 print:hidden" />}
      <section className={`${CAJA} min-w-0 ${grande ? 'fixed inset-3 z-[60] overflow-auto sm:inset-8 print:static' : ''} ${ancho === 'medio' ? 'lg:col-span-6' : 'lg:col-span-12'} ${suelto ? 'print:border-0 print:p-0 [&>header]:print:hidden' : ''}`}>
        <header className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-sm font-semibold">{titulo}</h2>
          {detalle && <span className="text-sm text-fg-muted">{detalle}</span>}
          <span className="flex gap-1 print:hidden">
            {hay && (
              <>
                <button type="button" aria-pressed={!!datos} onClick={() => setDatos(datos ? null : leer())} className={BOTON}>Datos</button>
                <button type="button" onClick={descargar} className={BOTON}>CSV</button>
              </>
            )}
            <button type="button" aria-pressed={grande} onClick={() => setGrande((g) => !g)} className={BOTON}>{grande ? 'Cerrar' : 'Ampliar'}</button>
          </span>
        </header>
        <div ref={cuerpo}>{children}</div>
        {datos && (
          <div className="mt-3 max-h-64 overflow-auto border-t border-line pt-2 print:hidden">
            <table className="w-full text-xs">
              <tbody>
                {datos.map((fila, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    {fila.map((c, j) => (
                      <td key={j} className={`p-1 tabular-nums ${j === 0 ? 'font-medium' : 'text-fg-muted'}`}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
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

/** Barras de promedio por curso o por grado, con la linea de aprobacion y la del promedio mostrado. Cada barra abre el detalle. */
export function Barras({ notas, por, corte, maximo, abrir, niveles = [] }: { notas: readonly Nota[]; por: (x: Nota) => string; corte: number; maximo: number; abrir: (clave: string) => void; niveles?: readonly Nivel[] }) {
  const [orden, setOrden] = useState<'nombre' | 'mayor' | 'menor'>('nombre');
  const nombres = nombresNivel(niveles);
  const general = promedio(notas) ?? 0;
  const grupos = agruparPor(notas, por).map((g) => ({ clave: g.clave, v: promedio(g.notas) as number, n: g.notas.length, bajo: pctReprobadas(g.notas, corte) }));
  if (orden !== 'nombre') grupos.sort((a, b) => (orden === 'mayor' ? b.v - a.v : a.v - b.v));
  return (
    <>
      {grupos.length > 2 && <Opciones etiqueta="Orden:" valor={orden} opciones={[['nombre', 'Por grupo'], ['mayor', 'Mayor a menor'], ['menor', 'Menor a mayor']] as const} poner={setOrden} />}
      <div className="flex gap-1">
        <div aria-hidden="true" className="mt-4 flex h-44 flex-col justify-between text-right text-[10px] tabular-nums text-fg-muted">
          {[1, 0.75, 0.5, 0.25, 0].map((t) => (
            <span key={t} className="leading-none">{Math.round(maximo * t)}</span>
          ))}
        </div>
        <div className="min-w-0 flex-1 overflow-x-auto">
          <div className="flex min-w-full items-end gap-2">
            {grupos.map((g) => (
              <button
                key={g.clave}
                type="button"
                onClick={() => abrir(g.clave)}
                aria-label={`${g.clave}: promedio ${coma(g.v)}. Ver estudiantes`}
                data-tip={tip(g.clave, `Promedio: ${coma(g.v)}`, `${g.v >= general ? '+' : '−'}${coma(Math.round(Math.abs(g.v - general) * 10) / 10)} frente al promedio mostrado`, `Por debajo: ${coma(g.bajo)} % de ${g.n}`)}
                className="group flex min-w-[2.75rem] flex-1 cursor-pointer flex-col items-center rounded hover:bg-surface-2"
              >
                <span className="h-4 text-xs tabular-nums text-fg-muted group-hover:font-semibold group-hover:text-fg">{coma(g.v)}</span>
                {/* La barra y las lineas se miden sobre la misma altura. */}
                <span className="relative flex h-44 w-full items-end justify-center border-b border-line">
                  {[25, 50, 75, 100].map((l) => (
                    <span key={l} aria-hidden="true" className="absolute inset-x-0 border-t border-line" style={{ bottom: `${l}%` }} />
                  ))}
                  <span className="relative w-full max-w-[3rem] rounded-t transition-all duration-500 group-hover:brightness-110 motion-reduce:transition-none" style={{ height: `${(g.v / maximo) * 100}%`, background: colorNivel(nivelDe(Math.round(g.v), corte, niveles), nombres.length) }} />
                  <span aria-hidden="true" className="absolute inset-x-0 border-t-2 border-dashed border-fg" style={{ bottom: `${(corte / maximo) * 100}%` }} />
                  <span aria-hidden="true" className="absolute inset-x-0 border-t-2 border-dotted border-primary" style={{ bottom: `${(general / maximo) * 100}%` }} />
                </span>
                <span className="whitespace-nowrap pt-1 text-xs text-fg-muted">{g.clave}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Leyenda partes={nombres.map((n, i) => ({ nombre: n, color: colorNivel(i, nombres.length) }))} />
        <p className="text-xs text-fg-muted">
          Rayas: {corte} para aprobar. Puntos: promedio mostrado ({coma(general)}).<span className="print:hidden"> Toca una barra para ver los estudiantes.</span>
        </p>
      </div>
    </>
  );
}

/** Linea del promedio por periodo; se pueden superponer los grupos para compararlos. */
export function Tendencia({ serie, corte, grupos = [] }: { serie: { etiqueta: string; v: number | null }[]; corte?: number; grupos?: { nombre: string; valores: (number | null)[] }[] }) {
  const { ocultas, alternar, setOcultas } = useOcultas();
  const [comparando, setComparando] = useState(false);
  const todas = [
    { nombre: 'Promedio', color: 'rgb(var(--c-primary))', valores: serie.map((s) => s.v) },
    ...(comparando ? grupos.map((g, i) => ({ ...g, color: color(i) })) : []),
  ];
  const lineas = todas.filter((l) => !ocultas.has(l.nombre));
  const valores = lineas.flatMap((l) => l.valores).filter((v): v is number => v !== null);
  if (serie.every((s) => s.v === null)) return <p className="text-sm text-fg-muted">Sin notas.</p>;
  const min = Math.floor((Math.min(...(valores.length ? valores : [0]), corte ?? 100) - 4) / 5) * 5;
  const max = Math.ceil((Math.max(...(valores.length ? valores : [100]), corte ?? 0) + 4) / 5) * 5;
  const x = (i: number) => (serie.length === 1 ? 220 : 60 + (i * 320) / (serie.length - 1));
  const y = (v: number) => 160 - ((v - min) / (max - min || 1)) * 140;
  const ancho = serie.length === 1 ? 340 : 320 / (serie.length - 1);
  return (
    <>
      {grupos.length > 1 && (
        <Opciones
          etiqueta="Ver:"
          valor={comparando ? 'grupos' : 'total'}
          opciones={[['total', 'Solo el promedio'], ['grupos', 'Comparar grupos']] as const}
          poner={(v) => {
            setComparando(v === 'grupos');
            setOcultas(new Set<string>());
          }}
        />
      )}
      <svg viewBox="0 0 420 188" width="100%" className="max-h-80" role="img" aria-label={`Promedio por periodo: ${serie.map((s) => `${s.etiqueta} ${coma(s.v)}`).join(', ')}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const v = min + (max - min) * t;
          return (
            <g key={t}>
              <line x1="30" x2="410" y1={y(v)} y2={y(v)} className="stroke-line" />
              <text x="26" y={y(v) + 3} textAnchor="end" className="fill-fg-muted" style={{ fontSize: 9 }}>{Math.round(v)}</text>
            </g>
          );
        })}
        {corte !== undefined && (
          <g>
            <line x1="30" x2="410" y1={y(corte)} y2={y(corte)} className="stroke-fg" strokeDasharray="5 4" />
            <text x="410" y={y(corte) - 3} textAnchor="end" className="fill-fg-muted" style={{ fontSize: 9 }}>aprueba</text>
          </g>
        )}
        {lineas.map((l) => {
          const p = l.valores.map((v, i) => (v === null ? null : { v, i })).filter((q): q is { v: number; i: number } => q !== null);
          if (!p.length) return null;
          const puntos = p.map((q) => `${x(q.i)},${y(q.v)}`).join(' ');
          const principal = l.nombre === 'Promedio';
          return (
            <g key={l.nombre}>
              {principal && !comparando && p.length > 1 && <polygon fill={l.color} opacity="0.15" points={`${x(p[0].i)},160 ${puntos} ${x(p[p.length - 1].i)},160`} />}
              <polyline fill="none" stroke={l.color} strokeWidth={principal ? 3 : 1.8} strokeLinejoin="round" points={puntos} />
              {p.map((q) => (
                <g key={q.i}>
                  <circle cx={x(q.i)} cy={y(q.v)} r={principal ? 4.5 : 3} fill={l.color} />
                  {!comparando && <text x={x(q.i)} y={y(q.v) - 9} textAnchor="middle" className="fill-fg" style={{ fontSize: 11 }}>{coma(q.v)}</text>}
                </g>
              ))}
            </g>
          );
        })}
        {serie.map((s, i) => (
          <g key={s.etiqueta}>
            <text x={x(i)} y="180" textAnchor="middle" className="fill-fg-muted" style={{ fontSize: 10 }}>{s.etiqueta}</text>
            <rect data-tip={tip(s.etiqueta, ...lineas.map((l) => `${l.nombre}: ${coma(l.valores[i])}`))} x={x(i) - ancho / 2} y="10" width={ancho} height="155" fill="currentColor" className="text-fg opacity-0 hover:opacity-5" />
          </g>
        ))}
      </svg>
      {comparando && <Leyenda partes={todas} ocultas={ocultas} alternar={alternar} />}
    </>
  );
}

/** Que tan parejo va cada grupo: el promedio de cada estudiante, de menor a mayor. La caja es la mitad central. */
export function Dispersion({ notas, por, corte, maximo }: { notas: readonly Nota[]; por: (x: Nota) => string; corte: number; maximo: number }) {
  const { estudiantes: ver } = useExplorar();
  const filas = agruparPor(notas, por).flatMap((g) => {
    const q = cuartiles(porEstudiante(g.notas, corte).map((e) => e.promedio));
    return q ? [{ clave: g.clave, notas: g.notas, q }] : [];
  });
  if (!filas.length) return null;
  const min = Math.max(0, Math.floor((Math.min(corte, ...filas.map((f) => f.q[0])) - 5) / 10) * 10);
  const en = (v: number) => ((v - min) / (maximo - min || 1)) * 100;
  return (
    <div>
      <ul className="space-y-1">
        {filas.map((f) => {
          const [bajo, q1, medio, q3, alto] = f.q;
          return (
            <li key={f.clave}>
              <button type="button" onClick={ver && (() => ver(f.clave, f.notas))} data-tip={tip(f.clave, `Más bajo: ${coma(bajo)}`, `Mitad central: ${coma(q1)} a ${coma(q3)}`, `Mediana: ${coma(medio)}`, `Más alto: ${coma(alto)}`)} className="grid w-full grid-cols-[4rem_1fr] items-center gap-2 rounded px-1 text-left text-sm hover:bg-surface-2">
                <span className="truncate">{f.clave}</span>
                <span aria-hidden="true" className="relative block h-6">
                  <span className="absolute inset-y-0 border-l-2 border-dashed border-fg-muted" style={{ left: `${en(corte)}%` }} />
                  <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-fg-muted" style={{ left: `${en(bajo)}%`, width: `${en(alto) - en(bajo)}%` }} />
                  <span className="absolute inset-y-1 rounded" style={{ left: `${en(q1)}%`, width: `${en(q3) - en(q1)}%`, background: medio < corte ? ROJO : AZUL }} />
                  <span className="absolute inset-y-0.5 w-1 -translate-x-1/2 rounded bg-fg" style={{ left: `${en(medio)}%` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 flex justify-between pl-[4.5rem] text-[10px] tabular-nums text-fg-muted">
        <span>{min}</span>
        <span>{maximo}</span>
      </p>
      <p className="text-xs text-fg-muted">Una caja corta es un grupo parejo; una larga, estudiantes muy distintos. La marca oscura es la mediana.</p>
    </div>
  );
}

/** Barra de niveles de un curso, con los mismos tonos que el resto de las graficas. */
export function Franja({ nombres, cuentas }: { nombres: readonly string[]; cuentas: readonly number[] }) {
  const todo = nombres.reduce((s, _, i) => s + (cuentas[i] ?? 0), 0);
  if (todo === 0) return <span className="block text-xs text-fg-muted">Sin notas</span>;
  const texto = nombres.map((n, i) => `${n} ${Math.round((100 * (cuentas[i] ?? 0)) / todo)} %`).join(', ');
  return (
    <span role="img" aria-label={texto} data-tip={tip('Niveles del curso', ...texto.split(', '))} className="flex h-3 gap-0.5 overflow-hidden rounded">
      {nombres.map((n, i) => (cuentas[i] ? <span key={n} style={{ flexGrow: cuentas[i], flexBasis: 0, background: colorNivel(i, nombres.length) }} /> : null))}
    </span>
  );
}

export function Niveles({ notas, corte, niveles }: { notas: readonly Nota[]; corte: number; niveles: readonly Nivel[] }) {
  const { estudiantes: ver } = useExplorar();
  const nombres = nombresNivel(niveles);
  return (
    <>
      <ul className="space-y-1.5">
        {agruparPor(notas, (x) => x.asignatura).map((g) => {
          const cuentas = nombres.map((_, i) => g.notas.filter((x) => nivelDe(x.n, corte, niveles) === i).length);
          const texto = nombres.map((n, i) => `${n} ${Math.round((100 * cuentas[i]) / g.notas.length)} %`).join(', ');
          return (
            <li key={g.clave} data-tip={tip(g.clave, ...nombres.map((n, i) => `${n}: ${cuentas[i]} (${Math.round((100 * cuentas[i]) / g.notas.length)} %)`))} onClick={ver && (() => ver(g.clave, g.notas))} className="grid cursor-pointer grid-cols-[8rem_1fr_3.5rem] items-center gap-2 rounded text-sm hover:bg-surface-2">
              <span className="truncate">{g.clave}</span>
              <span role="img" aria-label={texto} className="flex h-4 gap-0.5 overflow-hidden rounded">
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
  const { estudiantes: ver } = useExplorar();
  const [columna, setColumna] = useState('');
  const filas = agruparPor(notas, por);
  const columnas = Array.from(new Set(notas.map((x) => x.asignatura)));
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0.5 text-xs" onPointerLeave={() => setColumna('')}>
        <thead>
          <tr>
            <td />
            {columnas.map((c) => (
              <th key={c} scope="col" className={`rounded p-1 font-semibold ${columna === c ? 'bg-primary/15 text-fg' : 'text-fg-muted'}`}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave} className="[&:hover>th]:bg-primary/15">
              <th scope="row" className="whitespace-nowrap p-1 text-left font-semibold">{f.clave}</th>
              {columnas.map((c) => {
                const suyas = f.notas.filter((x) => x.asignatura === c);
                const v = promedio(suyas);
                return (
                  <td
                    key={c}
                    onPointerEnter={() => setColumna(c)}
                    data-tip={v === null ? undefined : tip(`${f.clave} · ${c}`, `Promedio: ${coma(v)}`, `Por debajo: ${coma(pctReprobadas(suyas, corte))} % de ${suyas.length}`)}
                    onClick={v === null || !ver ? undefined : () => ver(`${f.clave} · ${c}`, suyas)}
                    className={`rounded p-1.5 text-center tabular-nums ${v === null ? 'bg-surface-2 text-fg-muted' : 'cursor-pointer hover:ring-2 hover:ring-fg'}`}
                    style={v === null ? undefined : fondoCalor(v, corte, maximo)}
                  >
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
  const { estudiantes: ver } = useExplorar();
  const nombres = nombresNivel(niveles);
  const estudiantes = porEstudiante(notas, corte);
  const PIERDEN = ['Ninguna', '1 asignatura', '2 asignaturas', '3 o más'];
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
        <Dona titulo="Definitivas por nivel" pie="definitivas" elegir={ver && ((n) => ver(`Definitivas en nivel ${n}`, notas.filter((x) => nombres[nivelDe(x.n, corte, niveles)] === n)))} partes={nombres.map((n, i) => ({ nombre: n, color: colorNivel(i, nombres.length), valor: notas.filter((x) => nivelDe(x.n, corte, niveles) === i).length }))} />
        <Dona
          titulo="Estudiantes según lo que pierden"
          pie="estudiantes"
          elegir={
            ver &&
            ((n) => {
              const ids = new Set(estudiantes.filter((e) => Math.min(3, e.perdidas) === PIERDEN.indexOf(n)).map((e) => e.id));
              ver(`Pierden: ${n.toLowerCase()}`, notas.filter((x) => ids.has(x.estudiante)));
            })
          }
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
            <button type="button" key={r.desde} data-tip={tip(`De ${r.desde} a ${r.hasta}`, `${r.n} definitivas`, `${notas.length ? Math.round((100 * r.n) / notas.length) : 0} % del total`)} onClick={ver && (() => ver(`Notas entre ${r.desde} y ${r.hasta}`, notas.filter((x) => x.n >= r.desde && x.n <= r.hasta)))} className="flex min-w-0 flex-1 cursor-pointer flex-col items-center rounded hover:bg-surface-2">
              <span className="text-xs tabular-nums text-fg-muted">{r.n}</span>
              <span aria-hidden="true" className="flex h-28 w-full items-end border-b border-line">
                <span className="w-full rounded-t" style={{ height: `${(r.n / mayor) * 100}%`, background: colorNivel(nivelDe(r.desde, corte, niveles), nombres.length) }} />
              </span>
              <span className="pt-1 text-[10px] tabular-nums text-fg-muted">{r.desde}</span>
            </button>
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
