// Cola de guardado de la planilla: lo escrito se ve al instante, se envia en lotes y sobrevive a quedarse sin internet.
// Funciones puras; el componente solo las llama.

export interface Guardada {
  valor: number | null;
  version: number;
}

export interface Pendiente {
  valor: number | null;
  /** Version que se veia al escribir: si en el servidor ya hay otra, es un conflicto y no se pisa. */
  version: number;
  /** Lo que tiene el servidor cuando respondio «conflicto». Mientras exista, no se reenvia. */
  conflicto?: Guardada;
}

export interface Estado {
  base: Record<string, Guardada>;
  pendientes: Record<string, Pendiente>;
}

export interface Cambio {
  actividad: string;
  estudiante: string;
  valor: number | null;
  version: number;
}

export interface Respuesta {
  actividad: string;
  estudiante: string;
  estado: 'ok' | 'conflicto' | 'rechazada';
  motivo: string | null;
  valor: number | null;
  version: number;
}

export const clave = (actividad: string, estudiante: string) => `${actividad}:${estudiante}`;

export function desdeServidor(notas: readonly [string, string, number | null, number][], pendientes: Record<string, Pendiente> = {}): Estado {
  const base: Record<string, Guardada> = {};
  for (const [actividad, estudiante, valor, version] of notas) base[clave(actividad, estudiante)] = { valor, version };
  return { base, pendientes };
}

export function valorVisible(estado: Estado, k: string): number | null {
  const p = estado.pendientes[k];
  return p ? p.valor : (estado.base[k]?.valor ?? null);
}

export function escribir(estado: Estado, k: string, valor: number | null, enVuelo = false): Estado {
  const previo = estado.pendientes[k];
  const guardada = estado.base[k] ?? { valor: null, version: 0 };
  const pendientes = { ...estado.pendientes };
  // Volver a lo que ya esta guardado cancela el cambio, salvo que haya uno viajando que lo modificaria.
  if (valor === guardada.valor && !enVuelo && !previo?.conflicto) delete pendientes[k];
  else pendientes[k] = { valor, version: previo?.version ?? guardada.version, conflicto: previo?.conflicto };
  return { ...estado, pendientes };
}

export function porEnviar(estado: Estado, limite = 600): Cambio[] {
  return Object.entries(estado.pendientes)
    .filter(([, p]) => !p.conflicto)
    .slice(0, limite)
    .map(([k, p]) => {
      const [actividad, estudiante] = k.split(':');
      return { actividad, estudiante, valor: p.valor, version: p.version };
    });
}

export function aplicar(estado: Estado, enviados: readonly Cambio[], respuestas: readonly Respuesta[]): Estado {
  const base = { ...estado.base };
  const pendientes = { ...estado.pendientes };
  const enviado = new Map(enviados.map((c) => [clave(c.actividad, c.estudiante), c.valor]));
  for (const r of respuestas) {
    const k = clave(r.actividad, r.estudiante);
    const p = pendientes[k];
    if (r.estado === 'rechazada') {
      delete pendientes[k];
      continue;
    }
    base[k] = { valor: r.valor, version: r.version };
    if (!p) continue;
    if (r.estado === 'conflicto') pendientes[k] = { ...p, conflicto: { valor: r.valor, version: r.version } };
    // Si mientras viajaba se escribio otra cosa, queda pendiente sobre la version nueva.
    else if (p.valor === enviado.get(k)) delete pendientes[k];
    else pendientes[k] = { valor: p.valor, version: r.version };
  }
  return { base, pendientes };
}

/** El docente decide: dejar la suya (se reenvia sobre la version actual) o la del servidor. */
export function resolver(estado: Estado, k: string, quedarseCon: 'mia' | 'servidor'): Estado {
  const p = estado.pendientes[k];
  if (!p?.conflicto) return estado;
  const pendientes = { ...estado.pendientes };
  if (quedarseCon === 'mia') pendientes[k] = { valor: p.valor, version: p.conflicto.version };
  else delete pendientes[k];
  return { ...estado, pendientes };
}
