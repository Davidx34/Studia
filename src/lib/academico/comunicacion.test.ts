import { describe, expect, it } from 'vitest';
import { diasHasta, separar, textoPlazo, type Aviso } from './comunicacion';

describe('plazos', () => {
  it('cuenta dias entre fechas, tambien a traves de meses y años', () => {
    expect(diasHasta('2026-12-10', '2026-12-01')).toBe(9);
    expect(diasHasta('2027-01-02', '2026-12-30')).toBe(3);
    expect(diasHasta('2026-11-29', '2026-12-01')).toBe(-2);
  });
  it('dice como va el plazo y calla cuando ya se respondio', () => {
    const p = (estado: 'recibida' | 'respondida', vence: string) => ({ estado, vence });
    expect(textoPlazo(p('recibida', '2026-12-01'), '2026-12-01')).toBe('vence hoy');
    expect(textoPlazo(p('recibida', '2026-12-02'), '2026-12-01')).toBe('vence en 1 día');
    expect(textoPlazo(p('recibida', '2026-11-29'), '2026-12-01')).toBe('vencida hace 2 días');
    expect(textoPlazo(p('respondida', '2026-11-01'), '2026-12-01')).toBe('');
  });
});

describe('agenda', () => {
  const a = (id: string, fecha: string | null, publicado: string): Aviso => ({ id, titulo: id, cuerpo: '', audiencia: 'todos', fecha_evento: fecha, publicado_en: publicado, quien: null });
  it('separa eventos futuros (por fecha) de noticias (mas reciente primero)', () => {
    const r = separar([a('n1', null, '2026-11-01'), a('e2', '2026-12-20', '2026-11-02'), a('e1', '2026-12-05', '2026-11-03'), a('pasado', '2026-11-20', '2026-11-04'), a('n2', null, '2026-11-10')], '2026-12-01');
    expect(r.agenda.map((x) => x.id)).toEqual(['e1', 'e2']);
    expect(r.noticias.map((x) => x.id)).toEqual(['n2', 'pasado', 'n1']);
  });
});
