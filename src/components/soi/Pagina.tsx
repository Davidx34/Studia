// Piezas de pagina con el estilo de SOI para las pantallas de adultos. Sin estado: sirven en el servidor y en el navegador.
import Link from 'next/link';
import { ArrowLeft, type LucideIcon } from 'lucide-react';

export const TARJETA = 'rounded-2xl border border-line bg-surface shadow-card';
export const BOTON_PRINCIPAL = 'inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary hover:brightness-110';

export function Encabezado({ titulo, detalle, volver, children }: { titulo: string; detalle?: React.ReactNode; volver?: { href: string; nombre: string }; children?: React.ReactNode }) {
  return (
    <header>
      {volver && (
        <Link href={volver.href} className="inline-flex min-h-[32px] items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {volver.nombre}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-fg">{titulo}</h1>
          {detalle && <p className="text-sm text-fg-muted">{detalle}</p>}
        </div>
        {children}
      </div>
    </header>
  );
}

export type Tono = 'azul' | 'verde' | 'ambar' | 'rojo';
const TONOS: Record<Tono, string> = { azul: 'rgb(var(--c-d3))', verde: 'rgb(var(--c-d4))', ambar: 'rgb(var(--c-d2))', rojo: 'rgb(var(--c-d1))' };

/** Cifra destacada; va dentro de un <dl>. */
export function Cifra({ titulo, valor, detalle, icono: Icono, tono = 'azul' }: { titulo: string; valor: React.ReactNode; detalle?: string; icono?: LucideIcon; tono?: Tono }) {
  return (
    <div className={`${TARJETA} p-4`} style={{ borderTop: `4px solid ${TONOS[tono]}` }}>
      <dt className="flex items-center gap-2 text-sm text-fg-muted">
        {Icono && <Icono aria-hidden="true" className="h-4 w-4 shrink-0" />}
        {titulo}
      </dt>
      <dd className="text-3xl font-semibold tabular-nums text-fg">{valor}</dd>
      {detalle && <dd className="text-xs text-fg-muted">{detalle}</dd>}
    </div>
  );
}

/** Seccion con titulo, como las cajas de los reportes. */
export function Seccion({ titulo, detalle, className = '', children }: { titulo: string; detalle?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={`${TARJETA} min-w-0 p-4 ${className}`}>
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-semibold text-fg">{titulo}</h2>
        {detalle && <span className="text-sm text-fg-muted">{detalle}</span>}
      </header>
      {children}
    </section>
  );
}
