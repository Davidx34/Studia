'use client';

// Piezas de los reportes: cifra destacada, leyenda de niveles y barra de distribucion.
import { categoria, tonoNivel } from '@/lib/academico/colores';
import { porcentaje, type Nivel } from '@/lib/academico/reportes';

export function Cifra({ titulo, valor, detalle, tono }: { titulo: string; valor: string; detalle: string; tono: number }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <p className="flex items-center gap-2 text-sm text-fg-muted">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${categoria(tono).solido}`} />
        {titulo}
      </p>
      <p className="text-3xl font-semibold tabular-nums">{valor}</p>
      <p className="text-xs text-fg-muted">{detalle}</p>
    </div>
  );
}

export function Leyenda({ niveles, maximo }: { niveles: readonly Nivel[]; maximo: number }) {
  if (niveles.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Niveles de desempeño">
      {niveles.map((n, i) => {
        const t = tonoNivel(i, niveles.length);
        const hasta = i + 1 < niveles.length ? niveles[i + 1].desde - 1 : maximo;
        return (
          <li key={n.sigla} className={`rounded-lg px-2 py-1 text-xs ${t.fondo} ${t.texto}`}>
            <span className="font-bold">{n.sigla}</span> {n.nombre} {n.desde}–{hasta}
          </li>
        );
      })}
    </ul>
  );
}

export function Distribucion({ niveles, cuentas }: { niveles: readonly Nivel[]; cuentas: readonly number[] }) {
  const todo = niveles.reduce((n, _, i) => n + (cuentas[i] ?? 0), 0);
  if (todo === 0) return <span className="text-xs text-fg-muted">Sin notas</span>;
  const texto = niveles.map((n, i) => `${n.nombre} ${porcentaje(cuentas[i] ?? 0, todo)} %`).join(', ');
  return (
    <div role="img" aria-label={texto} title={texto} className="flex h-3 w-full min-w-[6rem] gap-0.5 overflow-hidden rounded">
      {niveles.map((n, i) => (cuentas[i] ? <span key={n.sigla} className={tonoNivel(i, niveles.length).solido} style={{ flexGrow: cuentas[i], flexBasis: 0 }} /> : null))}
    </div>
  );
}
