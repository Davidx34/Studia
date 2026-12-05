import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabase, hasServiceRoleKey } from '@/lib/supabase/admin';
import { callStudyModel, hasStudyProvider } from '@/lib/study/generate';
import { buildQueuedClass, takeDueClass } from '@/lib/memory/auto';
import { runInBackground } from '@/lib/server/background';

// La llama pg_cron (migracion 132), sin sesion: se autentica con la llave de class_memory_auto_key. Procesa una clase por llamada.
export const maxDuration = 300;

const same = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function POST(req: NextRequest) {
  const sent = req.headers.get('authorization') ?? '';
  if (!sent.startsWith('Bearer ') || !hasServiceRoleKey()) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  // Las tablas nuevas aun no estan en los tipos generados de Supabase.
  const admin: any = createAdminSupabase();
  const { data: key } = await admin.from('class_memory_auto_key').select('token').maybeSingle();
  if (!key?.token || !same(sent.slice(7), key.token)) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!hasStudyProvider()) return NextResponse.json({ status: 'sin proveedor de IA' }, { status: 503 });

  const item = await takeDueClass(admin);
  if (!item) return NextResponse.json({ status: 'nada pendiente' });
  runInBackground(buildQueuedClass(admin, item, callStudyModel));
  return NextResponse.json({ status: 'building' });
}
