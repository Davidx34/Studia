import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { activeSlug, classPath, groupOf, CLASS_GROUPS } from './classNav';

const DIR = path.join(process.cwd(), 'src/app/(teacher)/teacher/classrooms/[id]');
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

describe('orden de la clase del profesor', () => {
  it('las etapas van en el orden en que se trabaja, con los ajustes de IA al final', () => {
    expect(CLASS_GROUPS.map((g) => g.label)).toEqual(['Resumen', 'Preparar', 'Planear', 'Revisar', 'Seguir', 'Ajustes de IA']);
    expect(CLASS_GROUPS.filter((g) => g.step).map((g) => g.step)).toEqual([1, 2, 3, 4]);
  });
  it('TODA pagina de la clase tiene lugar en la navegacion, una sola vez', () => {
    const pages = fs
      .readdirSync(DIR, { withFileTypes: true })
      .filter((e) => e.isDirectory() && fs.existsSync(path.join(DIR, e.name, 'page.tsx')))
      .map((e) => e.name);
    const slugs = CLASS_GROUPS.flatMap((g) => g.sections.map((s) => s.slug));
    expect([...slugs].sort()).toEqual([...pages].sort());
  });
  it('reconoce la seccion abierta por segmento completo, tambien en subpaginas', () => {
    expect(activeSlug(classPath('c1', 'plan'), 'c1')).toBe('plan');
    expect(activeSlug('/teacher/classrooms/c1/plan/examen', 'c1')).toBe('plan');
    expect(activeSlug('/teacher/classrooms/c1', 'c1')).toBeNull();
    expect(activeSlug('/teacher/classrooms/otra/plan', 'c1')).toBeNull();
    expect(groupOf('plan')?.id).toBe('planear');
    expect(groupOf('planes')).toBeNull();
  });
  it('la clase abre en el resumen', () => {
    expect(read('src/app/(teacher)/teacher/classrooms/[id]/page.tsx')).toContain('/resumen`');
    expect(read('src/app/(teacher)/teacher/classrooms/page.tsx')).toContain('${c.id}/resumen');
  });
  it('el resumen lee con la sesion del profesor y comprueba que la clase es suya', () => {
    const page = read('src/app/(teacher)/teacher/classrooms/[id]/resumen/page.tsx');
    expect(page).toContain(".eq('teacher_id', user.id)");
    expect(page).not.toMatch(/createAdminSupabase|SERVICE_ROLE/);
  });
});
