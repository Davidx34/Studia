import { describe, expect, it } from 'vitest';
import { categoriasDe, enCarpeta, filtrarHilos, gruposDe, plantilla, SIN_FILTROS, sinLeer, type Hilo, type Persona } from './correo';

const p = (usuario: string, tipo: Persona['tipo'], extra: Partial<Persona> = {}): Persona => ({ usuario, nombre: usuario, tipo, cursos: [], asignaturas: [], areas: [], de: [], ...extra });
const personas = { ana: p('Ana Pérez', 'estudiante', { cursos: ['6-A'] }), mario: p('mario', 'docente', { cursos: ['7-B'], asignaturas: ['Inglés'], areas: ['Humanidades'] }) };
const h = (id: string, extra: Partial<Hilo> = {}): Hilo => ({ id, asunto: 'Excusa', categoria: 'excusa', ultimo_en: '2026-12-10T15:00:00Z', creado_por: 'ana', leido: false, destacado: false, archivado: false, papelera: false, otros: ['ana'], recibido: true, enviado: false, mensajes: 1, extracto: 'No pude ir', ultimo_autor: 'ana', ...extra });

describe('correo', () => {
  it('separa las carpetas: la papelera esconde de todo lo demas', () => {
    expect(enCarpeta(h('1', { papelera: true }), 'recibidos', personas)).toBe(false);
    expect(enCarpeta(h('1', { papelera: true }), 'papelera', personas)).toBe(true);
    expect(enCarpeta(h('1', { recibido: false, enviado: true }), 'recibidos', personas)).toBe(false);
    expect(enCarpeta(h('1'), 'de_estudiantes', personas)).toBe(true);
    expect(enCarpeta(h('1'), 'de_docentes', personas)).toBe(false);
  });

  it('filtra por curso, texto sin tildes, categoria y fecha de Colombia', () => {
    const hilos = [h('1'), h('2', { otros: ['mario'], categoria: 'actividad', asunto: 'Taller', ultimo_en: '2026-12-11T03:00:00Z' })];
    const ids = (f: Partial<typeof SIN_FILTROS>) => filtrarHilos(hilos, 'recibidos', { ...SIN_FILTROS, ...f }, personas).map((x) => x.id);
    expect(ids({ curso: '6-A' })).toEqual(['1']);
    expect(ids({ curso: '7-B' })).toEqual([]);
    expect(ids({ area: 'Humanidades' })).toEqual(['2']);
    expect(ids({ texto: 'perez' })).toEqual(['1']);
    expect(ids({ categoria: 'actividad' })).toEqual(['2']);
    expect(ids({ hasta: '2026-12-10' })).toEqual(['1', '2']);
  });

  it('cuenta los sin leer por bandeja', () => {
    expect(sinLeer([h('1'), h('2', { leido: true })], ['recibidos', 'de_estudiantes'], personas)).toEqual({ recibidos: 1, de_estudiantes: 1 });
  });

  it('organiza distinto segun el cargo', () => {
    expect(gruposDe('docente')[0]).toBe('estudiantes');
    expect(gruposDe('estudiante')).not.toContain('estudiantes');
    expect(categoriasDe('acudiente')[0]).toBe('excusa');
    expect(plantilla('excusa', 'estudiante').cuerpo).toContain('No asistí');
    expect(plantilla('excusa', 'acudiente').cuerpo).toContain('acudido');
  });
});
