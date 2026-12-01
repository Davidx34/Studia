'use client';

import { useEffect, useState } from 'react';
import { cargarResumen } from '@/lib/academico/datos';
import type { FilaResumen } from '@/lib/academico/reportes';

/** Resumen del periodo, refrescado al volver a la pestaña. `filas` es null mientras carga. */
export function useResumen(institucion: string, periodo: string) {
  const [estado, setEstado] = useState<{ de: string; filas: FilaResumen[] | null; fallo: boolean }>({ de: '', filas: null, fallo: false });

  useEffect(() => {
    let vivo = true;
    const traer = () =>
      cargarResumen(institucion, periodo)
        .then((filas) => vivo && setEstado({ de: periodo, filas, fallo: false }))
        .catch(() => vivo && setEstado((e) => ({ de: periodo, filas: e.de === periodo ? e.filas : null, fallo: true })));
    void traer();
    const alVer = () => {
      if (document.visibilityState === 'visible') void traer();
    };
    document.addEventListener('visibilitychange', alVer);
    return () => {
      vivo = false;
      document.removeEventListener('visibilitychange', alVer);
    };
  }, [institucion, periodo]);

  return estado.de === periodo ? { filas: estado.filas, fallo: estado.fallo } : { filas: null, fallo: false };
}
