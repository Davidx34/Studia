'use client';

// Estado de una planilla: carga, guarda en lotes lo escrito, reintenta sin internet y refresca lo que cambien otras personas.
import { useCallback, useEffect, useRef, useState } from 'react';
import { cargarPlanilla, guardarNotas, type Planilla } from '@/lib/academico/datos';
import { aplicar, desdeServidor, porEnviar, type Estado, type Pendiente } from '@/lib/academico/cola';

const REFRESCO_MS = 20_000;
const REINTENTO_MS = 8_000;

export type Guardado = 'al_dia' | 'guardando' | 'sin_conexion' | 'sin_permiso';

function leerPendientes(llave: string): Record<string, Pendiente> {
  try {
    return JSON.parse(localStorage.getItem(llave) || '{}') as Record<string, Pendiente>;
  } catch {
    return {};
  }
}

function escribirPendientes(llave: string, pendientes: Record<string, Pendiente>) {
  try {
    if (Object.keys(pendientes).length === 0) localStorage.removeItem(llave);
    else localStorage.setItem(llave, JSON.stringify(pendientes));
  } catch {
    // Sin almacenamiento (ventana privada): lo pendiente vive solo mientras la pagina este abierta.
  }
}

export function useNotas(usuario: string, asignacion: string, periodo: string) {
  const llave = `studia.academico.pendientes.${usuario}.${asignacion}.${periodo}`;
  const [planilla, setPlanilla] = useState<Planilla | null>(null);
  const [estado, setEstado] = useState<Estado>({ base: {}, pendientes: {} });
  const [guardado, setGuardado] = useState<Guardado>('al_dia');
  const [error, setError] = useState<string | null>(null);
  const [rechazadas, setRechazadas] = useState(0);
  const actual = useRef(estado);
  const viajando = useRef(false);
  const envios = useRef(0);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vivo = useRef(true);

  const fijar = useCallback(
    (nuevo: Estado) => {
      actual.current = nuevo;
      escribirPendientes(llave, nuevo.pendientes);
      if (vivo.current) setEstado(nuevo);
    },
    [llave]
  );

  const enviar = useCallback(async () => {
    if (viajando.current) return;
    const cambios = porEnviar(actual.current);
    if (cambios.length === 0) return;
    viajando.current = true;
    if (vivo.current) setGuardado('guardando');
    let siguio = false;
    try {
      const respuestas = await guardarNotas(asignacion, cambios);
      envios.current += 1;
      fijar(aplicar(actual.current, cambios, respuestas));
      const no = respuestas.filter((r) => r.estado === 'rechazada').length;
      if (no > 0 && vivo.current) setRechazadas((n) => n + no);
      if (vivo.current) setGuardado('al_dia');
      siguio = porEnviar(actual.current).length > 0;
    } catch (e) {
      if (vivo.current) setGuardado((e as { code?: string }).code === '42501' ? 'sin_permiso' : 'sin_conexion');
    } finally {
      viajando.current = false;
    }
    if (siguio) void enviar();
  }, [asignacion, fijar]);

  const programar = useCallback(() => {
    if (espera.current) clearTimeout(espera.current);
    espera.current = setTimeout(() => void enviar(), 500);
  }, [enviar]);

  const cambiar = useCallback(
    (transformar: (e: Estado) => Estado) => {
      fijar(transformar(actual.current));
      programar();
    },
    [fijar, programar]
  );

  const recargar = useCallback(async () => {
    const antes = envios.current;
    if (viajando.current) return;
    try {
      const datos = await cargarPlanilla(asignacion, periodo);
      // Una respuesta pedida antes de un guardado traeria valores viejos: se descarta.
      if (!vivo.current || envios.current !== antes || viajando.current) return;
      setPlanilla(datos);
      setError(null);
      fijar(desdeServidor(datos.notas, actual.current.pendientes));
    } catch (e) {
      if (vivo.current) setError((e as { code?: string }).code === '42501' ? 'No tienes permiso para ver esta planilla.' : 'No se pudo cargar la planilla. Revisa tu conexión.');
    }
  }, [asignacion, periodo, fijar]);

  useEffect(() => {
    vivo.current = true;
    actual.current = { base: {}, pendientes: leerPendientes(llave) };
    void recargar().then(() => void enviar());

    const alVolver = () => {
      void enviar();
      void recargar();
    };
    const alVer = () => {
      if (document.visibilityState === 'visible') alVolver();
    };
    const antesDeSalir = (e: BeforeUnloadEvent) => {
      if (Object.keys(actual.current.pendientes).length > 0) e.preventDefault();
    };
    window.addEventListener('online', alVolver);
    document.addEventListener('visibilitychange', alVer);
    window.addEventListener('beforeunload', antesDeSalir);
    const reintento = setInterval(() => void enviar(), REINTENTO_MS);
    const refresco = setInterval(() => {
      if (document.visibilityState === 'visible') void recargar();
    }, REFRESCO_MS);
    return () => {
      void enviar(); // al cambiar de planilla no se espera la pausa
      vivo.current = false;
      window.removeEventListener('online', alVolver);
      document.removeEventListener('visibilitychange', alVer);
      window.removeEventListener('beforeunload', antesDeSalir);
      clearInterval(reintento);
      clearInterval(refresco);
      if (espera.current) clearTimeout(espera.current);
    };
  }, [llave, recargar, enviar]);

  return { planilla, estado, guardado, error, rechazadas, cambiar, recargar };
}
