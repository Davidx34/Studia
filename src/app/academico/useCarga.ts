'use client';

import { useCallback, useEffect, useState } from 'react';
import { cargarCarga, type Carga } from '@/lib/academico/colegio';

export function useCarga(institucion: string) {
  const [carga, setCarga] = useState<Carga | null>(null);
  const [aviso, setAviso] = useState('');

  const recargar = useCallback(async () => {
    try {
      setCarga(await cargarCarga(institucion));
    } catch {
      setAviso('No se pudo cargar. Revisa tu conexión.');
    }
  }, [institucion]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  /** Hace un cambio y vuelve a leer; explica el cruce de horario. */
  const cambiar = async (accion: () => Promise<void>) => {
    setAviso('Guardando…');
    try {
      await accion();
      setAviso('Guardado.');
    } catch (e) {
      setAviso((e as Error).message === 'cruce_de_horario' ? 'No se puede: ese docente ya tiene otro curso a esa hora.' : 'No se pudo guardar. Revisa tu conexión.');
    }
    await recargar();
  };

  return { carga, aviso, cambiar };
}
