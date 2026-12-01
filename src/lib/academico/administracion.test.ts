import { describe, expect, it } from 'vitest';
import { mensajeDeError } from './administracion';

describe('mensajeDeError', () => {
  it('dice cual fila de la hoja fallo, contando el encabezado', () => {
    expect(mensajeDeError(new Error('fila_7_invalida'))).toContain('La fila 8 de la hoja');
  });
  it('explica los errores conocidos y no muestra los desconocidos', () => {
    expect(mensajeDeError(new Error('ultimo_coordinador'))).toContain('al menos una persona');
    expect(mensajeDeError(new Error('cuenta_no_disponible'))).toContain('ya está vinculada');
    expect(mensajeDeError(new Error('relation "escolar.x" does not exist'))).not.toContain('relation');
  });
});
