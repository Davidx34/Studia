import { describe, expect, it } from 'vitest';
import { definitiva, leerNota, leerPegado, nombreGrupo } from './notas';
import { aplicar, clave, desdeServidor, escribir, porEnviar, resolver, valorVisible, type Respuesta } from './cola';

const escala = { min: 1, max: 100, aprobacion: 60 };
const componentes = [
  { id: 's', nombre: 'Saber', peso: 40 },
  { id: 'h', nombre: 'Hacer', peso: 40 },
  { id: 'e', nombre: 'Ser', peso: 20 },
];
const actividades = [
  { id: 'q', nombre: 'Quiz', componente_id: 's' },
  { id: 'v', nombre: 'Evaluación', componente_id: 's' },
  { id: 't', nombre: 'Taller', componente_id: 'h' },
  { id: 'a', nombre: 'Actitud', componente_id: 'e' },
];
const con = (n: Record<string, number>) => (id: string) => n[id] ?? null;

describe('leerNota', () => {
  it('acepta enteros de 1 a 100 y vacio como borrar', () => {
    expect(leerNota(' 60 ', escala)).toBe(60);
    expect(leerNota('1', escala)).toBe(1);
    expect(leerNota('100', escala)).toBe(100);
    expect(leerNota('', escala)).toBeNull();
  });
  it('rechaza lo que no es una nota de la escala', () => {
    for (const mala of ['0', '101', '4.5', '4,5', '-3', 'abc', '1e2', '1000']) expect(leerNota(mala, escala)).toBeUndefined();
  });
});

describe('definitiva', () => {
  it('promedia dentro de cada componente y pondera los componentes', () => {
    // Saber 70, Hacer 80, Ser 90 -> 28 + 32 + 18 = 78
    expect(definitiva(componentes, actividades, con({ q: 60, v: 80, t: 80, a: 90 }))).toEqual({ valor: 78, conPeso: 100 });
  });
  it('dice con que peso se calculo cuando faltan componentes', () => {
    expect(definitiva(componentes, actividades, con({ q: 50, a: 80 }))).toEqual({ valor: 60, conPeso: 60 });
    expect(definitiva(componentes, actividades, con({}))).toEqual({ valor: null, conPeso: 0 });
  });
  it('redondea una sola vez y el medio sube', () => {
    // Saber 59,5, Hacer 59, Ser 60 -> 59,4: baja (redondear antes el componente la habria subido a 60).
    expect(definitiva(componentes, actividades, con({ q: 59, v: 60, t: 59, a: 60 })).valor).toBe(59);
    expect(definitiva([componentes[0]], actividades, con({ q: 59, v: 60 })).valor).toBe(60); // 59,5 -> 60
  });
});

describe('pegado y nombres', () => {
  it('separa filas y columnas de una hoja de calculo', () => {
    expect(leerPegado('60\t70\r\n80\t\r\n')).toEqual([['60', '70'], ['80', '']]);
    expect(nombreGrupo(5, 'A')).toBe('5.º A');
  });
});

describe('cola de guardado', () => {
  const k = clave('q', 'ana');
  const inicio = desdeServidor([['q', 'ana', 70, 3]]);
  const ok = (valor: number | null, version: number): Respuesta => ({ actividad: 'q', estudiante: 'ana', estado: 'ok', motivo: null, valor, version });

  it('muestra lo escrito y lo envia con la version que se veia', () => {
    const e = escribir(inicio, k, 85);
    expect(valorVisible(e, k)).toBe(85);
    expect(porEnviar(e)).toEqual([{ actividad: 'q', estudiante: 'ana', valor: 85, version: 3 }]);
  });
  it('volver al valor guardado cancela el envio', () => {
    expect(porEnviar(escribir(escribir(inicio, k, 85), k, 70))).toEqual([]);
  });
  it('al confirmar deja de estar pendiente', () => {
    const e = escribir(inicio, k, 85);
    const f = aplicar(e, porEnviar(e), [ok(85, 4)]);
    expect(f.pendientes).toEqual({});
    expect(f.base[k]).toEqual({ valor: 85, version: 4 });
  });
  it('lo escrito mientras viajaba no se pierde', () => {
    const e = escribir(inicio, k, 85);
    const enviados = porEnviar(e);
    const f = aplicar(escribir(e, k, 90, true), enviados, [ok(85, 4)]);
    expect(porEnviar(f)).toEqual([{ actividad: 'q', estudiante: 'ana', valor: 90, version: 4 }]);
  });
  it('un conflicto no se reenvia solo: lo decide el docente', () => {
    const e = escribir(inicio, k, 85);
    const f = aplicar(e, porEnviar(e), [{ ...ok(40, 7), estado: 'conflicto' }]);
    expect(porEnviar(f)).toEqual([]);
    expect(valorVisible(f, k)).toBe(85);
    expect(porEnviar(resolver(f, k, 'mia'))).toEqual([{ actividad: 'q', estudiante: 'ana', valor: 85, version: 7 }]);
    expect(valorVisible(resolver(f, k, 'servidor'), k)).toBe(40);
  });
  it('una rechazada vuelve a mostrar lo del servidor', () => {
    const e = escribir(inicio, k, 85);
    const f = aplicar(e, porEnviar(e), [{ ...ok(null, 0), estado: 'rechazada', motivo: 'periodo_cerrado' }]);
    expect(valorVisible(f, k)).toBe(70);
  });
  it('los pendientes recuperados conservan su version antigua', () => {
    const e = desdeServidor([['q', 'ana', 40, 7]], { [k]: { valor: 85, version: 3 } });
    expect(porEnviar(e)[0].version).toBe(3);
  });
});
