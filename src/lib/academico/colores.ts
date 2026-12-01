// Clases de color del control academico. Van escritas completas para que Tailwind las genere.

export interface Tono {
  texto: string;
  fondo: string;
  borde: string;
  solido: string;
}

/** Colores por componente o modulo, en orden fijo. */
export const CATEGORIAS: readonly Tono[] = [
  { texto: 'text-cat1', fondo: 'bg-cat1/15', borde: 'border-cat1', solido: 'bg-cat1' },
  { texto: 'text-cat2', fondo: 'bg-cat2/15', borde: 'border-cat2', solido: 'bg-cat2' },
  { texto: 'text-cat3', fondo: 'bg-cat3/15', borde: 'border-cat3', solido: 'bg-cat3' },
  { texto: 'text-cat4', fondo: 'bg-cat4/15', borde: 'border-cat4', solido: 'bg-cat4' },
  { texto: 'text-cat5', fondo: 'bg-cat5/15', borde: 'border-cat5', solido: 'bg-cat5' },
  { texto: 'text-cat6', fondo: 'bg-cat6/15', borde: 'border-cat6', solido: 'bg-cat6' },
];

/** Colores por nivel de desempeño, del mas bajo al mas alto. */
export const NIVELES: readonly Tono[] = [
  { texto: 'text-n1', fondo: 'bg-n1/15', borde: 'border-n1', solido: 'bg-n1' },
  { texto: 'text-n2', fondo: 'bg-n2/15', borde: 'border-n2', solido: 'bg-n2' },
  { texto: 'text-n3', fondo: 'bg-n3/15', borde: 'border-n3', solido: 'bg-n3' },
  { texto: 'text-n4', fondo: 'bg-n4/15', borde: 'border-n4', solido: 'bg-n4' },
];

export const categoria = (i: number): Tono => CATEGORIAS[i % CATEGORIAS.length];

/** Con menos o mas de cuatro niveles, el primero es siempre el rojo y el ultimo siempre el verde. */
export function tonoNivel(indice: number, total: number): Tono {
  if (indice <= 0) return NIVELES[0];
  if (total <= 1 || indice >= total - 1) return NIVELES[3];
  return NIVELES[Math.min(2, Math.round((indice * 3) / (total - 1)) || 1)];
}
