'use client';

// Estructura comun de las pantallas de ADULTOS (SOI y aprendizaje del profesor): menu lateral por grupos, barra de cuenta arriba y, en el movil, el menu se abre con un boton.
// El estudiante NO la usa. Los colores salen de la clase .soi (src/app/globals.css).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Menu, X, type LucideIcon } from 'lucide-react';
import { cn } from '@/components/ui/cn';

export interface ItemMenu {
  href: string;
  nombre: string;
  icono: LucideIcon;
}

export interface GrupoMenu {
  nombre?: string;
  items: ItemMenu[];
}

export interface MarcaMenu {
  titulo: string;
  subtitulo: string;
  href: string;
  logoUrl?: string | null;
  color?: string | null;
}

interface Props {
  marca: MarcaMenu;
  grupos: GrupoMenu[];
  activo: (href: string) => boolean;
  ruta: string;
  acciones: React.ReactNode;
  pie?: React.ReactNode;
  aviso?: React.ReactNode;
  children: React.ReactNode;
}

function Marca({ marca }: { marca: MarcaMenu }) {
  return (
    <Link href={marca.href} className="flex min-w-0 items-center gap-3 rounded-lg">
      {marca.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={marca.logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg bg-side-fg object-contain p-0.5" />
      ) : (
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary font-bold text-on-primary" style={marca.color ? { background: marca.color } : undefined}>
          {marca.titulo.charAt(0)}
        </span>
      )}
      <span className="min-w-0 leading-tight">
        <span className="line-clamp-2 font-semibold text-side-strong">{marca.titulo}</span>
        <span className="block truncate text-xs text-side-fg">{marca.subtitulo}</span>
      </span>
    </Link>
  );
}

function Navegacion({ grupos, activo }: Pick<Props, 'grupos' | 'activo'>) {
  return (
    <nav aria-label="Principal" className="space-y-4">
      {grupos.map((g, i) => (
        <div key={g.nombre ?? i}>
          {g.nombre && <p className="mb-1 px-3 text-xs font-semibold text-side-fg/80">{g.nombre}</p>}
          <ul className="space-y-0.5">
            {g.items.map(({ href, nombre, icono: Icono }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={activo(href) ? 'page' : undefined}
                  className={cn(
                    'flex min-h-[40px] items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 motion-reduce:transition-none',
                    activo(href) ? 'bg-side-on font-semibold text-side-strong' : 'text-side-fg hover:bg-side-on/60 hover:text-side-strong'
                  )}
                >
                  <Icono aria-hidden="true" className="h-4 w-4 shrink-0" />
                  {nombre}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Estructura({ marca, grupos, activo, ruta, acciones, pie, aviso, children }: Props) {
  const [abierto, setAbierto] = useState(false);
  useEffect(() => setAbierto(false), [ruta]);

  return (
    <div className="theme-scope soi min-h-dvh bg-bg text-fg md:flex">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-on-primary">
        Saltar al contenido
      </a>

      <aside className="hidden md:sticky md:top-0 md:flex md:h-dvh w-60 shrink-0 flex-col gap-5 overflow-y-auto bg-side p-3 print:!hidden">
        <div className="px-1 pt-1">
          <Marca marca={marca} />
        </div>
        <div className="flex-1">
          <Navegacion grupos={grupos} activo={activo} />
        </div>
        {pie && <div className="border-t border-side-on px-3 pt-3 text-xs text-side-fg">{pie}</div>}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b border-line bg-surface print:hidden">
          <div className="flex min-h-[56px] flex-wrap items-center justify-end gap-2 px-3 py-1 sm:px-6">
            <button
              type="button"
              onClick={() => setAbierto((a) => !a)}
              aria-expanded={abierto}
              aria-controls="menu-movil"
              className="mr-auto inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line-strong px-3 text-sm font-medium md:hidden"
            >
              {abierto ? <X aria-hidden="true" className="h-4 w-4" /> : <Menu aria-hidden="true" className="h-4 w-4" />}
              Menú
            </button>
            {acciones}
          </div>
          <div id="menu-movil" className={cn('max-h-[70dvh] space-y-4 overflow-y-auto bg-side p-3 md:hidden', !abierto && 'hidden')}>
            <Marca marca={marca} />
            <Navegacion grupos={grupos} activo={activo} />
            {pie && <div className="border-t border-side-on px-3 pt-3 text-xs text-side-fg">{pie}</div>}
          </div>
        </header>

        {aviso}
        <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 space-y-4 p-4 focus:outline-none sm:p-6 print:max-w-none print:p-0">
          {children}
        </main>
      </div>
    </div>
  );
}
