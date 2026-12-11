'use client';

// Lo interactivo de los reportes: ficha al pasar o tocar una marca, y las acciones de explorar (ver estudiantes o filtrar).
// Cada marca declara `data-tip="Titulo|linea|linea"`; con eso tambien se arman la tabla y el CSV de cada grafica.
import { createContext, useContext, useEffect, useState } from 'react';
import type { Nota } from '@/lib/academico/reporteGrafico';

export interface Explorar {
  /** Abre la lista de estudiantes de esas definitivas. */
  estudiantes?: (titulo: string, notas: readonly Nota[]) => void;
  /** Filtra todo el reporte. */
  filtrar?: (campo: 'asignatura' | 'curso' | 'grado', valor: string) => void;
}

const Contexto = createContext<Explorar>({});
export const ProveedorExplorar = Contexto.Provider;
export const useExplorar = () => useContext(Contexto);

export const tip = (...lineas: (string | number)[]) => lineas.join('|');

export function Ficha() {
  const [f, setF] = useState<{ lineas: string[]; x: number; y: number } | null>(null);
  useEffect(() => {
    const ver = (objetivo: EventTarget | null, x?: number, y?: number) => {
      const marca = objetivo instanceof Element ? objetivo.closest('[data-tip]') : null;
      if (!marca) return setF(null);
      const r = marca.getBoundingClientRect();
      setF({ lineas: (marca.getAttribute('data-tip') ?? '').split('|'), x: x ?? r.left + r.width / 2, y: y ?? r.top });
    };
    const mover = (e: PointerEvent) => ver(e.target, e.clientX, e.clientY);
    const enfocar = (e: FocusEvent) => ver(e.target);
    const quitar = () => setF(null);
    document.addEventListener('pointermove', mover);
    document.addEventListener('pointerdown', mover);
    document.addEventListener('focusin', enfocar);
    document.addEventListener('scroll', quitar, true);
    return () => {
      document.removeEventListener('pointermove', mover);
      document.removeEventListener('pointerdown', mover);
      document.removeEventListener('focusin', enfocar);
      document.removeEventListener('scroll', quitar, true);
    };
  }, []);
  if (!f) return null;
  const izquierda = Math.max(8, Math.min(f.x + 14, window.innerWidth - 232));
  const arriba = f.y + 150 > window.innerHeight ? f.y - 12 - 20 * f.lineas.length - 16 : f.y + 16;
  return (
    <div role="tooltip" className="pointer-events-none fixed z-[90] w-56 rounded-xl border border-line-strong bg-surface p-2.5 text-xs text-fg shadow-xl print:hidden" style={{ left: izquierda, top: Math.max(8, arriba) }}>
      <p className="font-semibold">{f.lineas[0]}</p>
      {f.lineas.slice(1).map((l) => (
        <p key={l} className="tabular-nums text-fg-muted">{l}</p>
      ))}
    </div>
  );
}

/** Botones pequenos para elegir el orden o la vista. */
export function Opciones<T extends string>({ etiqueta, valor, opciones, poner }: { etiqueta: string; valor: T; opciones: readonly (readonly [T, string])[]; poner: (v: T) => void }) {
  return (
    <div role="group" aria-label={etiqueta} className="mb-2 flex flex-wrap items-center gap-1 text-xs print:hidden">
      <span className="text-fg-muted">{etiqueta}</span>
      {opciones.map(([v, nombre]) => (
        <button key={v} type="button" aria-pressed={v === valor} onClick={() => poner(v)} className={`min-h-[28px] rounded-full border px-2.5 ${v === valor ? 'border-primary bg-primary/10 font-semibold text-primary-text' : 'border-line text-fg-muted hover:bg-surface-2'}`}>
          {nombre}
        </button>
      ))}
    </div>
  );
}
