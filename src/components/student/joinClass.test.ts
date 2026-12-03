import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

describe('un estudiante con cuenta puede unirse a una clase con codigo', () => {
  it('"Mis clases" ofrece el formulario con y sin clases', () => {
    expect(read('src/app/(student)/dashboard/MyClassesSection.tsx').match(/<JoinClassForm \/>/g)).toHaveLength(2);
  });

  it('el formulario usa la funcion que valida el codigo, nunca inserta la inscripcion', () => {
    const src = read('src/app/(student)/dashboard/JoinClassForm.tsx');
    expect(src).toContain("rpc('join_classroom_by_code'");
    expect(src).not.toContain('class_enrollments');
    expect(src).toContain('label="Código de la clase"');
  });
});
