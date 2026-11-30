import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { createAdminSupabase, hasServiceRoleKey, MISSING_SERVICE_KEY_MESSAGE } from '@/lib/supabase/admin';
import { callInteractiveModel, hasStudyProvider } from '@/lib/study/generate';
import { QUOTA_POLICIES, consumeQuota, quotaDeniedBody } from '@/lib/security/rateLimit';
import { buildClassReport } from '@/lib/teacher/attention';
import { loadClassInput } from '@/lib/teacher/attentionLoad';
import { generateInsights, MAX_TOPICS, type InsightTopic } from '@/lib/teacher/insights';

// Sugerencias de la IA para los temas que se fallan en UNA clase. Solo el profesor DUEÑO. Del navegador solo llega el id de la clase: los datos se recalculan aqui. No guarda nada.
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const classroomId = typeof body?.classroomId === 'string' ? body.classroomId : '';
    if (!UUID_RE.test(classroomId)) return fail(400, 'classroomId invalido');

    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return fail(401, 'No autenticado');

    const { data: classroom } = await supabase.from('classrooms').select('id, name').eq('id', classroomId).eq('teacher_id', user.id).maybeSingle();
    if (!classroom) return fail(404, 'Clase no encontrada');

    const { input } = await loadClassInput(supabase, { id: classroom.id, name: classroom.name ?? '' });
    const weak = buildClassReport(input, new Date())
      .topics.filter((t) => t.weak)
      .sort((a, b) => b.errorPct - a.errorPct)
      .slice(0, MAX_TOPICS);
    if (weak.length === 0) return fail(409, 'No hay temas con suficientes respuestas falladas para pedir sugerencias.');

    const ids = weak.flatMap((t) => t.hardest.map((q) => q.questionId));
    const { data: questions, error } = await supabase.from('lesson_questions').select('id, type, q, opts, ok').in('id', ids);
    if (error) return fail(500, 'No pudimos leer las preguntas.');
    const byId = new Map((questions ?? []).map((q: any) => [q.id, q]));

    const topics: InsightTopic[] = weak.map((t) => ({
      title: t.title,
      errorPct: t.errorPct,
      questions: t.hardest.flatMap((h) => {
        const q: any = byId.get(h.questionId);
        if (!q) return [];
        const answer = q.type === 'multiple_choice' && Array.isArray(q.opts) && typeof q.opts[q.ok] === 'string' ? q.opts[q.ok] : null;
        return [{ text: String(q.q ?? ''), answer, wrong: h.wrong, answers: h.answers }];
      }),
    }));

    if (!hasStudyProvider()) return fail(503, 'No hay un proveedor de IA configurado.');
    if (!hasServiceRoleKey()) return fail(503, MISSING_SERVICE_KEY_MESSAGE);
    // El cupo se consume despues de comprobar que hay algo que preguntar y antes de llamar a la IA.
    const admin: any = createAdminSupabase();
    const quota = await consumeQuota((fn, args) => admin.rpc(fn, args), user.id, QUOTA_POLICIES.teacherInsights);
    if (!quota.allowed) return NextResponse.json(quotaDeniedBody(quota.retryAfterSeconds, 'sugerencias a la IA'), { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } });

    const result = await generateInsights(topics, callInteractiveModel);
    if (!result.ok) return fail(result.reason === 'noResponse' ? 503 : 502, result.reason === 'noResponse' ? 'La IA no respondió. Inténtalo en unos minutos.' : 'La respuesta de la IA no sirvió. Inténtalo de nuevo.');
    return NextResponse.json({ ok: true, insights: result.insights });
  } catch (e) {
    console.error('[teacher/insights] error:', e instanceof Error ? e.message : e);
    return fail(500, 'Error inesperado.');
  }
}
