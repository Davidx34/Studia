'use client';

// Graficas de color de los reportes. El color nunca va solo: siempre hay nombre y cifra al lado.
import { useState } from 'react';
import { coma } from './formato';
import { Opciones, tip, useExplorar } from './Interactivo';

/** Ocho colores en orden fijo (validados para daltonismo) y gris para lo que pase de ocho. */
export const color = (i: number) => (i >= 0 && i < 8 ? `rgb(var(--c-v${i + 1}))` : 'rgb(var(--c-line-strong))');

/** Colores de desempeno, del mas bajo al mas alto: rojo, ambar, azul, verde. */
export const colorNivel = (indice: number, total: number) => {
  const n = indice <= 0 ? 1 : indice >= total - 1 ? 4 : total > 3 && indice >= total / 2 ? 3 : 2;
  return `rgb(var(--c-d${n}))`;
};
export const ROJO = 'rgb(var(--c-d1))';
export const AMBAR = 'rgb(var(--c-d2))';
export const AZUL = 'rgb(var(--c-d3))';
export const VERDE = 'rgb(var(--c-d4))';
export const GRIS = 'rgb(var(--c-line-strong))';

export interface Parte {
  nombre: string;
  valor: number;
  color: string;
}

const pct = (v: number, total: number) => (total ? Math.round((100 * v) / total) : 0);

/** Con `alternar`, cada nombre muestra u oculta su serie. */
export function Leyenda({ partes, ocultas, alternar }: { partes: readonly { nombre: string; color: string }[]; ocultas?: ReadonlySet<string>; alternar?: (nombre: string) => void }) {
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-fg-muted">
      {partes.map((p) => {
        const marca = (
          <>
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: ocultas?.has(p.nombre) ? 'transparent' : p.color, boxShadow: `inset 0 0 0 1.5px ${p.color}` }} />
            <span className={ocultas?.has(p.nombre) ? 'line-through' : ''}>{p.nombre}</span>
          </>
        );
        return alternar ? (
          <button key={p.nombre} type="button" aria-pressed={!ocultas?.has(p.nombre)} onClick={() => alternar(p.nombre)} className="flex min-h-[28px] items-center gap-1.5 rounded px-1 hover:bg-surface-2">
            {marca}
          </button>
        ) : (
          <span key={p.nombre} className="flex items-center gap-1.5">{marca}</span>
        );
      })}
    </p>
  );
}

export function useOcultas() {
  const [ocultas, setOcultas] = useState<ReadonlySet<string>>(new Set<string>());
  const alternar = (n: string) =>
    setOcultas((o) => {
      const s = new Set(Array.from(o));
      if (!s.delete(n)) s.add(n);
      return s;
    });
  return { ocultas, alternar, setOcultas };
}

export function Dona({ titulo, partes, centro, pie, elegir }: { titulo?: string; partes: readonly Parte[]; centro?: string; pie?: string; elegir?: (nombre: string) => void }) {
  const [sobre, setSobre] = useState('');
  const total = partes.reduce((s, p) => s + p.valor, 0);
  const R = 40;
  const LARGO = 2 * Math.PI * R;
  const una = partes.find((p) => p.nombre === sobre);
  let corrido = 0;
  return (
    <figure className="flex min-w-0 break-inside-avoid flex-wrap items-center justify-center gap-4" onPointerLeave={() => setSobre('')}>
      {titulo && <figcaption className="w-full text-center text-sm font-medium">{titulo}</figcaption>}
      <svg viewBox="0 0 100 100" className="h-40 w-40 shrink-0" role="img" aria-label={partes.map((p) => `${p.nombre}: ${p.valor}`).join(', ')}>
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="14" className="stroke-surface-2" />
        {total > 0 &&
          partes.map((p) => {
            const arco = (p.valor / total) * LARGO;
            const inicio = corrido;
            corrido += arco;
            if (!p.valor) return null;
            return (
              <circle key={p.nombre} data-tip={tip(p.nombre, `${p.valor} · ${pct(p.valor, total)} %`)} onPointerEnter={() => setSobre(p.nombre)} onClick={elegir && (() => elegir(p.nombre))} cx="50" cy="50" r={R} fill="none" stroke={p.color} strokeWidth={sobre === p.nombre ? 18 : 14} opacity={sobre && sobre !== p.nombre ? 0.35 : 1} strokeDasharray={`${Math.max(0.5, arco - 1)} ${LARGO}`} strokeDashoffset={-inicio} transform="rotate(-90 50 50)" className={`transition-all ${elegir ? 'cursor-pointer' : ''}`} />
            );
          })}
        <text x="50" y={pie || una ? 49 : 54} textAnchor="middle" className="pointer-events-none fill-fg font-semibold" style={{ fontSize: 15 }}>{una ? `${pct(una.valor, total)} %` : centro ?? total}</text>
        {(pie || una) && <text x="50" y="61" textAnchor="middle" className="pointer-events-none fill-fg-muted" style={{ fontSize: 7.5 }}>{una ? `${una.valor} ${pie ?? ''}` : pie}</text>}
      </svg>
      <ul className="space-y-1 text-xs">
        {partes.map((p) => {
          const fila = (
            <>
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
              <span>{p.nombre}</span>
              <span className="tabular-nums text-fg-muted">
                {p.valor} · {pct(p.valor, total)} %
              </span>
            </>
          );
          return (
            <li key={p.nombre} onPointerEnter={() => setSobre(p.nombre)}>
              {elegir ? (
                <button type="button" onClick={() => elegir(p.nombre)} onFocus={() => setSobre(p.nombre)} className="flex items-center gap-1.5 rounded px-1 text-left hover:bg-surface-2">{fila}</button>
              ) : (
                <span className="flex items-center gap-1.5 px-1">{fila}</span>
              )}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

type Orden = 'mayor' | 'menor' | 'nombre';
const ORDENES = [['mayor', 'Mayor a menor'], ['menor', 'Menor a mayor'], ['nombre', 'Nombre']] as const;

/** Barras horizontales con la linea de aprobacion opcional. Se pueden reordenar y, con `elegir`, filtrar al tocar. */
export function Ranking({ filas, maximo, corte, sufijo = '', elegir }: { filas: readonly { nombre: string; valor: number; color: string }[]; maximo: number; corte?: number; sufijo?: string; elegir?: (nombre: string) => void }) {
  const [orden, setOrden] = useState<Orden>('mayor');
  const ordenadas = [...filas].sort((a, b) => (orden === 'nombre' ? a.nombre.localeCompare(b.nombre, 'es', { numeric: true }) : orden === 'mayor' ? b.valor - a.valor : a.valor - b.valor));
  const puestos = [...filas].sort((a, b) => b.valor - a.valor).map((f) => f.nombre);
  return (
    <>
      {filas.length > 2 && <Opciones etiqueta="Orden:" valor={orden} opciones={ORDENES} poner={setOrden} />}
      <ul className="space-y-1">
        {ordenadas.map((f) => (
          <li key={f.nombre}>
            <button
              type="button"
              onClick={elegir && (() => elegir(f.nombre))}
              data-tip={tip(f.nombre, `Valor: ${coma(f.valor)}${sufijo}`, `Puesto ${puestos.indexOf(f.nombre) + 1} de ${filas.length}`, ...(corte !== undefined ? [`${f.valor >= corte ? 'Sobre' : 'Bajo'} la nota para aprobar por ${coma(Math.round(Math.abs(f.valor - corte) * 10) / 10)}`] : []))}
              className={`grid w-full grid-cols-[minmax(5rem,10rem)_1fr_3.5rem] items-center gap-2 rounded px-1 py-0.5 text-left text-sm hover:bg-surface-2 ${elegir ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <span className="truncate">{f.nombre}</span>
              <span aria-hidden="true" className="relative h-4 rounded bg-surface-2">
                <span className="block h-4 rounded transition-all duration-500 motion-reduce:transition-none" style={{ width: `${Math.min(100, (f.valor / Math.max(1, maximo)) * 100)}%`, background: f.color }} />
                {corte !== undefined && <span className="absolute inset-y-0 border-l-2 border-dashed border-fg" style={{ left: `${(corte / maximo) * 100}%` }} />}
              </span>
              <span className="text-right text-xs tabular-nums">
                {coma(f.valor)}
                {sufijo}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Barras apiladas: una fila por grupo y un color por parte. La leyenda oculta o muestra partes. */
export function Apiladas({ partes, filas }: { partes: readonly { nombre: string; color: string }[]; filas: readonly { nombre: string; valores: readonly number[] }[] }) {
  const { ocultas, alternar } = useOcultas();
  const suma = (f: { valores: readonly number[] }) => f.valores.reduce((s, v, i) => s + (ocultas.has(partes[i].nombre) ? 0 : v), 0);
  const mayor = Math.max(1, ...filas.map(suma));
  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {filas.map((f) => {
          const total = suma(f);
          const texto = partes.map((p, i) => `${p.nombre}: ${f.valores[i]}`).join(', ');
          return (
            <li key={f.nombre} className="grid grid-cols-[minmax(4rem,9rem)_1fr_3rem] items-center gap-2 rounded text-sm hover:bg-surface-2">
              <span className="truncate">{f.nombre}</span>
              <span role="img" aria-label={texto} className="flex h-5 gap-0.5" style={{ width: `${(total / mayor) * 100}%` }}>
                {f.valores.map((v, i) => (v && !ocultas.has(partes[i].nombre) ? <span key={partes[i].nombre} data-tip={tip(f.nombre, `${partes[i].nombre}: ${v} (${pct(v, total)} %)`, `Total: ${total}`)} className="first:rounded-l last:rounded-r hover:brightness-110" style={{ flexGrow: v, flexBasis: 0, background: partes[i].color }} /> : null))}
              </span>
              <span className="text-right text-xs tabular-nums text-fg-muted">{total}</span>
            </li>
          );
        })}
      </ul>
      <Leyenda partes={partes} ocultas={ocultas} alternar={alternar} />
    </div>
  );
}

/** Columnas verticales, apiladas si hay mas de una parte. */
export function Columnas({ partes, filas }: { partes: readonly { nombre: string; color: string }[]; filas: readonly { nombre: string; valores: readonly number[] }[] }) {
  const { ocultas, alternar } = useOcultas();
  const suma = (f: { valores: readonly number[] }) => f.valores.reduce((s, v, i) => s + (ocultas.has(partes[i].nombre) ? 0 : v), 0);
  const mayor = Math.max(1, ...filas.map(suma));
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <div className="flex min-w-full items-end gap-1.5">
          {filas.map((f) => {
            const total = suma(f);
            const texto = `${f.nombre}: ${partes.map((p, i) => `${p.nombre} ${f.valores[i]}`).join(', ')}`;
            return (
              <div key={f.nombre} data-tip={tip(f.nombre, ...partes.map((p, i) => `${p.nombre}: ${coma(f.valores[i])}`))} className="flex min-w-[2.25rem] flex-1 flex-col items-center rounded hover:bg-surface-2">
                <span className="text-xs tabular-nums text-fg-muted">{coma(total)}</span>
                <span role="img" aria-label={texto} className="flex h-32 w-full flex-col-reverse items-center gap-0.5 border-b border-line">
                  {f.valores.map((v, i) => (v && !ocultas.has(partes[i].nombre) ? <span key={partes[i].nombre} className="w-full max-w-[2.5rem] transition-all duration-500 last:rounded-t motion-reduce:transition-none" style={{ height: `${(v / mayor) * 100}%`, background: partes[i].color }} /> : null))}
                </span>
                <span className="max-w-full truncate pt-1 text-xs text-fg-muted">{f.nombre}</span>
              </div>
            );
          })}
        </div>
      </div>
      {partes.length > 1 && <Leyenda partes={partes} ocultas={ocultas} alternar={alternar} />}
    </div>
  );
}

/** Cuanto subio (verde, a la derecha) o bajo (rojo, a la izquierda) cada fila. */
export function Cambios({ filas }: { filas: readonly { nombre: string; cambio: number }[] }) {
  const { filtrar } = useExplorar();
  const mayor = Math.max(1, ...filas.map((f) => Math.abs(f.cambio)));
  return (
    <ul className="space-y-1.5">
      {filas.map((f) => (
        <li key={f.nombre} data-tip={tip(f.nombre, `${f.cambio > 0 ? 'Subió' : f.cambio < 0 ? 'Bajó' : 'Igual'}: ${coma(Math.abs(f.cambio))} puntos`)} onClick={filtrar && (() => filtrar('asignatura', f.nombre))} className="grid cursor-pointer grid-cols-[minmax(5rem,10rem)_1fr_3.5rem] items-center gap-2 rounded px-1 text-sm hover:bg-surface-2">
          <span className="truncate">{f.nombre}</span>
          <span aria-hidden="true" className="relative h-4">
            <span className="absolute inset-y-0 left-1/2 border-l border-line-strong" />
            <span className="absolute inset-y-0.5 rounded" style={{ width: `${(Math.abs(f.cambio) / mayor) * 50}%`, left: f.cambio >= 0 ? '50%' : undefined, right: f.cambio < 0 ? '50%' : undefined, background: f.cambio >= 0 ? VERDE : ROJO }} />
          </span>
          <span className="text-right text-xs tabular-nums">
            {f.cambio > 0 ? '▲ ' : f.cambio < 0 ? '▼ ' : ''}
            {coma(Math.abs(f.cambio))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Linea pequena con relleno; sirve en las cifras clave y en la evolucion por asignatura. */
export function Chispa({ valores, tono, alto = 28, escala }: { valores: readonly (number | null)[]; tono: string; alto?: number; escala?: [number, number] }) {
  const p = valores.map((v, i) => ({ v, x: valores.length === 1 ? 50 : (i * 100) / (valores.length - 1) })).filter((q): q is { v: number; x: number } => q.v !== null);
  if (p.length < 2) return null;
  const min = escala ? escala[0] : Math.min(...p.map((q) => q.v));
  const rango = (escala ? escala[1] : Math.max(...p.map((q) => q.v))) - min || 1;
  const puntos = p.map((q) => `${q.x},${26 - ((q.v - min) / rango) * 22}`).join(' ');
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" width="100%" height={alto} aria-hidden="true">
      <polygon points={`${p[0].x},30 ${puntos} ${p[p.length - 1].x},30`} fill={tono} opacity="0.18" />
      <polyline points={puntos} fill="none" stroke={tono} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Evolucion({ filas, corte }: { filas: readonly { nombre: string; valores: readonly (number | null)[]; color: string }[]; corte: number }) {
  const { filtrar } = useExplorar();
  // Todas las tarjetas usan la misma escala: asi un cambio pequeno no parece grande.
  const todos = filas.flatMap((f) => f.valores).filter((v): v is number => v !== null);
  const escala: [number, number] = [Math.min(...todos) - 5, Math.max(...todos) + 5];
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 print:grid-cols-3">
      {filas.map((f) => {
        const hay = f.valores.filter((v): v is number => v !== null);
        const ultimo = hay.length ? hay[hay.length - 1] : null;
        return (
          <li key={f.nombre} data-tip={tip(f.nombre, ...f.valores.map((v, i) => `Periodo ${i + 1}: ${coma(v)}`))} onClick={filtrar && (() => filtrar('asignatura', f.nombre))} className="cursor-pointer break-inside-avoid overflow-hidden rounded-xl border border-line transition hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transform-none">
            <div className="flex items-baseline justify-between gap-2 px-2 pt-2">
              <span className="truncate text-xs font-medium">{f.nombre}</span>
              <span className={`text-lg font-semibold tabular-nums ${ultimo !== null && ultimo < corte ? 'text-danger' : ''}`}>{coma(ultimo)}</span>
            </div>
            <Chispa valores={f.valores} tono={f.color} alto={44} escala={escala} />
            <div className="h-1" style={{ background: f.color }} />
          </li>
        );
      })}
    </ul>
  );
}
