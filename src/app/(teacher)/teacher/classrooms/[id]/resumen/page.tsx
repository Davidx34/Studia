import { redirect } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import { createServerSupabase } from '@/lib/supabase/server';
import { MIN_EVIDENCE } from '@/lib/mastery/mastery';
import { classPath, CLASS_GROUPS } from '@/lib/teacher/classNav';
import { nextStep, stageSummaries, type ClassCounts } from '@/lib/teacher/classSummary';

// Entrada de la clase: en que etapa va y que toca hacer. Todo se LEE con la sesion del profesor (RLS) y son solo conteos.
export default async function ClassSummaryPage({ params }: { params: { id: string } }) {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: classroom } = await supabase.from('classrooms').select('id').eq('id', params.id).eq('teacher_id', user.id).maybeSingle();
  if (!classroom) redirect('/teacher/classrooms');

  const head = { count: 'exact' as const, head: true };
  const [materials, failed, objectives, modules, students] = await Promise.all([
    supabase.from('teaching_materials').select('id', head).eq('classroom_id', params.id).eq('processing_status', 'completed'),
    supabase.from('teaching_materials').select('id', head).eq('classroom_id', params.id).eq('processing_status', 'failed'),
    supabase.from('classroom_learning_objectives').select('id', head).eq('classroom_id', params.id),
    supabase.from('content_modules').select('id, auto_generated, is_active').eq('classroom_id', params.id),
    supabase.from('class_enrollments').select('id', head).eq('classroom_id', params.id),
  ]);

  const moduleRows = modules.data ?? [];
  const moduleIds = moduleRows.map((m) => m.id);
  // Las aprobadas se leen por modulo (de a 1000, el maximo por peticion) para avisar cuales no alcanzan.
  const approvedByModule = async () => {
    const perModule = new Map<string, number>();
    for (let from = 0; moduleIds.length && from < 10_000; from += 1000) {
      const { data, error } = await supabase.from('lesson_questions').select('module_id').in('module_id', moduleIds).eq('review_status', 'approved').order('id').range(from, from + 999);
      if (error) return { perModule, error };
      for (const row of data ?? []) perModule.set(row.module_id, (perModule.get(row.module_id) ?? 0) + 1);
      if ((data?.length ?? 0) < 1000) break;
    }
    return { perModule, error: null };
  };
  const waiting = async () => (moduleIds.length ? supabase.from('lesson_questions').select('id', head).in('module_id', moduleIds).in('review_status', ['human_review', 'pending']) : { count: 0, error: null });
  const [approved, pending] = await Promise.all([approvedByModule(), waiting()]);

  // Si una consulta falla no se muestra un «0» que parezca cierto.
  if ([materials, failed, objectives, modules, students, approved, pending].some((r) => r.error)) {
    return (
      <p role="alert" className="rounded-2xl bg-danger/10 border border-danger/30 p-4 text-sm text-danger">
        No pudimos cargar el resumen. Recarga la página; las demás secciones siguen disponibles arriba.
      </p>
    );
  }

  // Aparte: si esta lectura falla, el resumen sigue; solo no se sugiere el punto de partida.
  const db: any = supabase;
  const sources = await db.from('course_sources').select('id', head).eq('classroom_id', params.id).not('confirmed_at', 'is', null);

  const counts: ClassCounts = {
    sourcesConfirmed: sources.error ? undefined : (sources.count ?? 0),
    materialsReady: materials.count ?? 0,
    materialsFailed: failed.count ?? 0,
    objectives: objectives.count ?? 0,
    modules: moduleRows.length,
    modulesVisible: moduleRows.filter((m) => m.auto_generated && m.is_active).length,
    questionsApproved: Array.from(approved.perModule.values()).reduce((s, n) => s + n, 0),
    modulesShort: moduleRows.filter((m) => m.auto_generated && m.is_active && (approved.perModule.get(m.id) ?? 0) < MIN_EVIDENCE).length,
    questionsPending: pending.count ?? 0,
    students: students.count ?? 0,
  };
  const next = nextStep(counts);
  const firstSlug = (id: string) => CLASS_GROUPS.find((g) => g.id === id)!.sections[0].slug;

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-fg">Resumen de la clase</h2>

      <div className="rounded-2xl border border-primary/30 bg-primary/10 p-5 flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[14rem]">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary-text">Siguiente paso</p>
          <p className="mt-1 text-base font-semibold text-fg">{next.action}</p>
          <p className="text-sm text-fg-muted">{next.reason}</p>
        </div>
        <Link href={classPath(params.id, next.slug)} className="inline-flex min-h-[44px] items-center gap-2 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold transition hover:brightness-110 motion-reduce:transition-none">
          Ir ahora <ArrowRight aria-hidden="true" className="w-4 h-4" />
        </Link>
      </div>

      <ol className="grid gap-3 sm:grid-cols-2">
        {stageSummaries(counts).map((s) => (
          <li key={s.id}>
            <Link href={classPath(params.id, firstSlug(s.id))} className="block h-full rounded-2xl border border-line bg-surface shadow-card p-4 transition hover:border-line-strong motion-reduce:transition-none">
              <span className="flex items-center gap-2">
                {s.done ? <CheckCircle2 aria-hidden="true" className="w-5 h-5 text-primary-text" /> : <Circle aria-hidden="true" className="w-5 h-5 text-fg-muted" />}
                <span className="text-sm font-semibold text-fg">
                  {s.step}. {s.title}
                </span>
                <span className="ml-auto text-xs text-fg-muted">{s.done ? 'Listo' : 'Pendiente'}</span>
              </span>
              <span className="block mt-2 text-sm text-fg-muted">{s.detail}</span>
              {s.warning && (
                <span className="mt-2 flex items-start gap-2 text-sm text-fg">
                  <AlertTriangle aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-accent-text" /> {s.warning}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
