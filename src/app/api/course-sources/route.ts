import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { createAdminSupabase, hasServiceRoleKey, MISSING_SERVICE_KEY_MESSAGE } from '@/lib/supabase/admin';
import { parseAnalysis } from '@/lib/courseSources/analysis';
import { analyzeSource } from '@/lib/courseSources/analyze';
import { extractSourceText } from '@/lib/courseSources/extract';
import { SOURCE_KINDS, SOURCE_LIMITS, type SourceKind } from '@/lib/courseSources/types';
import { hasStudyProvider } from '@/lib/study/generate';
import { creationCaller, logGeneration, modelLabels } from '@/lib/ai/creation';
import { QUOTA_POLICIES, consumeQuota, quotaDeniedBody } from '@/lib/security/rateLimit';

// Punto de partida del curso (guia y examen final). SOLO el profesor DUEÑO de la clase; el navegador no escribe la tabla (migracion 129). El examen es secreto.
//   multipart (classroomId, kind, file | text): lee el documento, lo analiza y lo guarda SIN confirmar (reemplaza el anterior).
//   JSON {classroomId, kind, analysis}: el profesor confirma (y corrige) lo que la IA entendio.
export const maxDuration = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  try {
    if (Number(req.headers.get('content-length') ?? 0) > SOURCE_LIMITS.maxFileBytes + 100_000) return fail(413, 'El archivo supera los 4 MB.');
    const isForm = (req.headers.get('content-type') ?? '').includes('multipart/form-data');
    const form = isForm ? await req.formData().catch(() => null) : null;
    const body: any = isForm ? null : await req.json().catch(() => null);
    const field = (name: string): unknown => (form ? form.get(name) : body?.[name]);

    const classroomId = String(field('classroomId') ?? '');
    const kind = String(field('kind') ?? '') as SourceKind;
    if (!UUID_RE.test(classroomId) || !SOURCE_KINDS.includes(kind)) return fail(400, 'Solicitud inválida.');

    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return fail(401, 'No autenticado');
    // Propiedad con la sesion del profesor (RLS): una clase ajena no aparece.
    const { data: classroom } = await supabase.from('classrooms').select('id').eq('id', classroomId).eq('teacher_id', user.id).maybeSingle();
    if (!classroom) return fail(404, 'Clase no encontrada');
    if (!hasServiceRoleKey()) return fail(503, MISSING_SERVICE_KEY_MESSAGE);
    const admin: any = createAdminSupabase();

    if (!form) {
      const analysis = parseAnalysis(kind, body?.analysis);
      if (!analysis) return fail(400, 'No queda nada que confirmar.');
      const now = new Date().toISOString();
      const { data, error } = await admin.from('course_sources').update({ analysis, confirmed_at: now, updated_at: now }).eq('classroom_id', classroomId).eq('kind', kind).select('id');
      if (error) return fail(500, 'No se pudo guardar.');
      if (!data?.length) return fail(404, 'Primero sube el documento.');
      return NextResponse.json({ ok: true });
    }

    if (!hasStudyProvider()) return fail(503, 'No hay un proveedor de IA configurado.');
    const entry = form.get('file');
    const file = entry !== null && typeof entry === 'object' && entry.size > 0 ? entry : null;
    const pasted = String(form.get('text') ?? '').trim();
    if (!file && !pasted) return fail(400, 'Sube un archivo o pega el texto.');
    if (file && file.size > SOURCE_LIMITS.maxFileBytes) return fail(413, 'El archivo supera los 4 MB.');

    const quota = await consumeQuota((fn, args) => admin.rpc(fn, args), user.id, QUOTA_POLICIES.courseSource);
    if (!quota.allowed) return NextResponse.json(quotaDeniedBody(quota.retryAfterSeconds, 'analizar documentos'), { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } });

    const filename = file ? file.name.slice(0, 200) || 'documento' : 'Texto pegado.txt';
    const startedAt = Date.now();
    const extracted = await extractSourceText(filename, file ? new Uint8Array(await file.arrayBuffer()) : new TextEncoder().encode(pasted));
    if (!extracted.ok) return fail(422, extracted.message);

    // Lo que tardo leer el archivo se descuenta del plazo de la IA.
    const writer = creationCaller({ deadlineMs: 270_000 - (Date.now() - startedAt) });
    const result = await analyzeSource(kind, extracted.text, writer.call);
    await logGeneration(admin, { task: 'course_source', classroomId }, writer.served);
    if (!result.ok) return fail(result.reason === 'noResponse' ? 503 : 422, result.message);
    const analysis = { ...result.analysis, models: modelLabels(writer.served), warnings: [...extracted.warnings, ...result.analysis.warnings].slice(0, 20) };

    const { error } = await admin
      .from('course_sources')
      .upsert({ classroom_id: classroomId, teacher_id: user.id, kind, filename, content: extracted.text, analysis, confirmed_at: null, updated_at: new Date().toISOString() }, { onConflict: 'classroom_id,kind' });
    if (error) {
      console.error('[course-sources] guardar:', error.message);
      return fail(500, 'No se pudo guardar.');
    }
    return NextResponse.json({ ok: true, filename, analysis });
  } catch (e) {
    console.error('[course-sources] error:', e instanceof Error ? e.message : 'desconocido');
    return fail(500, 'Error inesperado.');
  }
}
