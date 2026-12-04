import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('la barra inferior no tapa el final de la pagina', () => {
  it('el espacio se mantiene en todos los anchos donde la barra se ve (hasta md); sm:p-8 lo borraba', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/components/student/StudentShell.tsx'), 'utf8');
    expect(src).toContain('sm:p-8 pb-28 sm:pb-28 md:pb-8');
  });
});
