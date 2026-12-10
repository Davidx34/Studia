'use client';

// Graficas de color de los reportes. El color nunca va solo: siempre hay nombre y cifra al lado.
import { coma } from './formato';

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

export function Leyenda({ partes }: { partes: readonly { nombre: string; color: string }[] }) {
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-fg-muted">
      {partes.map((p) => (
        <span key={p.nombre} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
          {p.nombre}
        </span>
      ))}
    </p>
  );
}

export function Dona({ titulo, partes, centro, pie }: { titulo?: string; partes: readonly Parte[]; centro?: string; pie?: string }) {
  const total = partes.reduce((s, p) => s + p.valor, 0);
  const R = 40;
  const LARGO = 2 * Math.PI * R;
  let corrido = 0;
  return (
    <figure className="flex min-w-0 break-inside-avoid flex-wrap items-center justify-center gap-4">
      {titulo && <figcaption className="w-full text-center text-sm font-medium">{titulo}</figcaption>}
      <svg viewBox="0 0 100 100" className="h-36 w-36 shrink-0" role="img" aria-label={partes.map((p) => `${p.nombre}: ${p.valor}`).join(', ')}>
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="16" className="stroke-surface-2" />
        {total > 0 &&
          partes.map((p) => {
            const arco = (p.valor / total) * LARGO;
            const inicio = corrido;
            corrido += arco;
            if (!p.valor) return null;
            return (
              <circle key={p.nombre} cx="50" cy="50" r={R} fill="none" stroke={p.color} strokeWidth="16" strokeDasharray={`${Math.max(0.5, arco - 1)} ${LARGO}`} strokeDashoffset={-inicio} transform="rotate(-90 50 50)">
                <title>{`${p.nombre}: ${p.valor} (${pct(p.valor, total)} %)`}</title>
              </circle>
            );
          })}
        <text x="50" y={pie ? 49 : 54} textAnchor="middle" className="fill-fg font-semibold" style={{ fontSize: 15 }}>{centro ?? total}</text>
        {pie && <text x="50" y="61" textAnchor="middle" className="fill-fg-muted" style={{ fontSize: 7.5 }}>{pie}</text>}
      </svg>
      <ul className="space-y-1 text-xs">
        {partes.map((p) => (
          <li key={p.nombre} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            <span>{p.nombre}</span>
            <span className="tabular-nums text-fg-muted">
              {p.valor} · {pct(p.valor, total)} %
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** Barras horizontales con la linea de aprobacion opcional. */
export function Ranking({ filas, maximo, corte, sufijo = '' }: { filas: readonly { nombre: string; valor: number; color: string }[]; maximo: number; corte?: number; sufijo?: string }) {
  return (
    <ul className="space-y-1.5">
      {filas.map((f) => (
        <li key={f.nombre} title={`${f.nombre}: ${coma(f.valor)}${sufijo}`} className="grid grid-cols-[minmax(5rem,10rem)_1fr_3.5rem] items-center gap-2 text-sm">
          <span className="truncate">{f.nombre}</span>
          <span aria-hidden="true" className="relative h-4 rounded bg-surface-2">
            <span className="block h-4 rounded" style={{ width: `${Math.min(100, (f.valor / Math.max(1, maximo)) * 100)}%`, background: f.color }} />
            {corte !== undefined && <span className="absolute inset-y-0 border-l-2 border-dashed border-fg" style={{ left: `${(corte / maximo) * 100}%` }} />}
          </span>
          <span className="text-right text-xs tabular-nums">
            {coma(f.valor)}
            {sufijo}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Barras apiladas: una fila por grupo y un color por parte. */
export function Apiladas({ partes, filas }: { partes: readonly { nombre: string; color: string }[]; filas: readonly { nombre: string; valores: readonly number[] }[] }) {
  const mayor = Math.max(1, ...filas.map((f) => f.valores.reduce((s, v) => s + v, 0)));
  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {filas.map((f) => {
          const total = f.valores.reduce((s, v) => s + v, 0);
          const texto = partes.map((p, i) => `${p.nombre}: ${f.valores[i]}`).join(', ');
          return (
            <li key={f.nombre} className="grid grid-cols-[minmax(4rem,9rem)_1fr_3rem] items-center gap-2 text-sm">
              <span className="truncate" title={f.nombre}>{f.nombre}</span>
              <span role="img" aria-label={texto} title={texto} className="flex h-5 gap-0.5" style={{ width: `${(total / mayor) * 100}%` }}>
                {f.valores.map((v, i) => (v ? <span key={partes[i].nombre} className="first:rounded-l last:rounded-r" style={{ flexGrow: v, flexBasis: 0, background: partes[i].color }} /> : null))}
              </span>
              <span className="text-right text-xs tabular-nums text-fg-muted">{total}</span>
            </li>
          );
        })}
      </ul>
      <Leyenda partes={partes} />
    </div>
  );
}

/** Columnas verticales, apiladas si hay mas de una parte. */
export function Columnas({ partes, filas }: { partes: readonly { nombre: string; color: string }[]; filas: readonly { nombre: string; valores: readonly number[] }[] }) {
  const mayor = Math.max(1, ...filas.map((f) => f.valores.reduce((s, v) => s + v, 0)));
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <div className="flex min-w-full items-end gap-1.5">
          {filas.map((f) => {
            const total = f.valores.reduce((s, v) => s + v, 0);
            const texto = `${f.nombre}: ${partes.map((p, i) => `${p.nombre} ${f.valores[i]}`).join(', ')}`;
            return (
              <div key={f.nombre} title={texto} className="flex min-w-[2.25rem] flex-1 flex-col items-center">
                <span className="text-xs tabular-nums text-fg-muted">{coma(total)}</span>
                <span role="img" aria-label={texto} className="flex h-32 w-full flex-col-reverse items-center gap-0.5 border-b border-line">
                  {f.valores.map((v, i) => (v ? <span key={partes[i].nombre} className="w-full max-w-[2.5rem] last:rounded-t" style={{ height: `${(v / mayor) * 100}%`, background: partes[i].color }} /> : null))}
                </span>
                <span className="max-w-full truncate pt-1 text-xs text-fg-muted">{f.nombre}</span>
              </div>
            );
          })}
        </div>
      </div>
      {partes.length > 1 && <Leyenda partes={partes} />}
    </div>
  );
}

/** Cuanto subio (verde, a la derecha) o bajo (rojo, a la izquierda) cada fila. */
export function Cambios({ filas }: { filas: readonly { nombre: string; cambio: number }[] }) {
  const mayor = Math.max(1, ...filas.map((f) => Math.abs(f.cambio)));
  return (
    <ul className="space-y-1.5">
      {filas.map((f) => (
        <li key={f.nombre} className="grid grid-cols-[minmax(5rem,10rem)_1fr_3.5rem] items-center gap-2 text-sm">
          <span className="truncate" title={f.nombre}>{f.nombre}</span>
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
  // Todas las tarjetas usan la misma escala: asi un cambio pequeno no parece grande.
  const todos = filas.flatMap((f) => f.valores).filter((v): v is number => v !== null);
  const escala: [number, number] = [Math.min(...todos) - 5, Math.max(...todos) + 5];
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 print:grid-cols-3">
      {filas.map((f) => {
        const hay = f.valores.filter((v): v is number => v !== null);
        const ultimo = hay.length ? hay[hay.length - 1] : null;
        return (
          <li key={f.nombre} title={`${f.nombre}: ${f.valores.map((v, i) => `P${i + 1} ${coma(v)}`).join(', ')}`} className="break-inside-avoid overflow-hidden rounded-xl border border-line">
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
