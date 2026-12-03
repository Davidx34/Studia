import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

const sql = fs
  .readFileSync(path.join(process.cwd(), 'supabase/migrations/131_inscribir_sin_recursion.sql'), 'utf8')
  .replace(/\r\n/g, '\n')
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n');

// El comportamiento real (dueño inscribe; clase ajena, a nombre de otro, estudiante solo y anon: negados) se verifico en
// produccion en una transaccion revertida. Esto evita que alguien quite las defensas.
describe('migracion 131: inscribir sin recursion de politicas', () => {
  it('la politica ya no consulta classrooms directamente (ahi estaba el ciclo)', () => {
    const policy = sql.slice(sql.indexOf('ALTER POLICY class_enrollments_insert'));
    expect(policy).toContain('public.teaches_classroom(classroom_id)');
    expect(policy).toContain('teacher_id = (SELECT auth.uid())');
    expect(policy).not.toContain('public.classrooms');
  });

  it('la funcion solo responde sobre quien llama y no queda para anon', () => {
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain("SET search_path TO ''");
    expect(sql).toContain('c.teacher_id = auth.uid()');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.teaches_classroom(uuid) FROM PUBLIC, anon;');
    expect(sql).not.toMatch(/GRANT EXECUTE[^;]*\banon\b/);
  });
});
