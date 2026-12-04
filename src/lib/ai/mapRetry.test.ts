import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/generate-classroom-map/index.ts'), 'utf8');

describe('generar el mapa: reintento y mensaje', () => {
  it('intenta una segunda vez y, si falla, devuelve un mensaje que la app puede mostrar', () => {
    expect(src.match(/callMapDesigner\(GEMINI_API_KEY!, prompt\)/g)).toHaveLength(2);
    expect(src).toContain('El servicio de IA no respondió');
  });
});
