'use client';

// Piezas compartidas por los tableros de inicio.
import { useEffect, useRef, useState } from 'react';
import { aplanar, cargarNotasReporte, type Nota } from '@/lib/academico/reporteGrafico';
import { Lista } from '../reportes/Bloques';

/** Definitivas del periodo y del anterior. `notas` es null mientras carga. */
export function useNotas(institucion: string, periodo: string, anterior: string | null) {
  const [estado, setEstado] = useState<{ de: string; notas: Nota[]; antes: Nota[] } | null>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    let vivo = true;
    setFallo(false);
    Promise.all([
      cargarNotasReporte(institucion, periodo),
      // Sin periodo anterior (o si falla) el tablero se ve igual, sin comparacion.
      anterior ? cargarNotasReporte(institucion, anterior).catch(() => null) : null,
    ])
      .then(([a, b]) => vivo && setEstado({ de: periodo, notas: aplanar(a.estudiantes), antes: b ? aplanar(b.estudiantes) : [] }))
      .catch(() => vivo && setFallo(true));
    return () => {
      vivo = false;
    };
  }, [institucion, periodo, anterior]);
  const listo = estado?.de === periodo ? estado : null;
  return { notas: listo?.notas ?? null, antes: listo?.antes ?? [], fallo };
}

/** Ventana con los estudiantes de lo que se toco en una grafica. */
export function Detalle({ titulo, notas, corte, cerrar }: { titulo: string; notas: readonly Nota[]; corte: number; cerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal?.();
  }, []);
  return (
    <dialog ref={ref} onClose={cerrar} aria-label={titulo} className="m-auto max-h-[85dvh] w-[min(46rem,95vw)] overflow-y-auto rounded-2xl border border-line bg-surface p-4 text-fg backdrop:bg-black/50">
      <div className="mb-3 flex items-center gap-3">
        <h2 className="mr-auto font-semibold">{titulo}</h2>
        <button type="button" onClick={() => ref.current?.close()} className="min-h-[44px] rounded-xl border border-line-strong px-4 text-sm">
          Cerrar
        </button>
      </div>
      <Lista notas={notas} corte={corte} />
    </dialog>
  );
}
