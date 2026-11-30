import { describe, it, expect } from 'vitest';
import { hasCausalLink, withoutSymbolSuffix } from './extract';

describe('withoutSymbolSuffix: el simbolo no forma parte del nombre', () => {
  it('quita un parentesis final de simbolos', () => {
    expect(withoutSymbolSuffix('Precios (p_x, p_y)')).toBe('Precios');
    expect(withoutSymbolSuffix('Ingreso (M)')).toBe('Ingreso');
    expect(withoutSymbolSuffix('Bien x (x)')).toBe('Bien x');
  });
  it('conserva siglas, aclaraciones y parentesis que no van al final', () => {
    for (const name of ['Tasa marginal de sustitución (TMS)', 'Roma (ciudad)', 'Función f(x) lineal', 'Siglo V (a.C.)', 'Precios']) expect(withoutSymbolSuffix(name)).toBe(name);
  });
  it('no deja el nombre vacio', () => {
    expect(withoutSymbolSuffix('x (y)')).toBe('x (y)');
  });
});

describe('expresiones causales con contraccion y en presente', () => {
  it('«gracias al» y «debido al» cuentan igual que «gracias a» y «debido a»', () => {
    expect(hasCausalLink('Gracias al riego, las cosechas aumentaron.', 'riego', 'cosechas')).toBe(true);
    expect(hasCausalLink('Los puertos crecieron debido al comercio.', 'comercio', 'puertos')).toBe(true);
    expect(hasCausalLink('La ruta cambió a causa del hielo.', 'hielo', 'ruta')).toBe(true);
  });
  it('verbos en presente', () => {
    expect(hasCausalLink('El cierre de los estomas provoca una caída de la fotosíntesis.', 'estomas', 'fotosíntesis')).toBe(true);
    expect(hasCausalLink('La fricción genera calor.', 'fricción', 'calor')).toBe(true);
  });
  it('el sentido se sigue exigiendo', () => {
    expect(hasCausalLink('Gracias al riego, las cosechas aumentaron.', 'cosechas', 'riego')).toBe(false);
    expect(hasCausalLink('La fricción genera calor.', 'calor', 'fricción')).toBe(false);
  });
});
