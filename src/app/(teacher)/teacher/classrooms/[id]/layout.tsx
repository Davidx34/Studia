import { notFound, redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase/server';
import { Encabezado } from '@/components/soi/Pagina';
import ClassroomTabs from './ClassroomTabs';

export default async function ClassroomLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { id: string };
}) {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: classroom } = await supabase
    .from('classrooms')
    .select('id, name, description, subject_area, grade_level, join_code, is_active, teacher_id')
    .eq('id', params.id)
    .eq('teacher_id', user.id)
    .single();

  if (!classroom) notFound();

  // Cuantas preguntas esperan decision: se avisa en la etapa «Revisar» (la misma consulta de esa pagina).
  const { data: mods } = await supabase.from('content_modules').select('id').eq('classroom_id', classroom.id);
  const moduleIds = (mods ?? []).map((m) => m.id);
  const { count: pendingReview } = moduleIds.length
    ? await supabase.from('lesson_questions').select('id', { count: 'exact', head: true }).in('module_id', moduleIds).in('review_status', ['human_review', 'pending'])
    : { count: 0 };

  return (
    <div className="space-y-4">
      <div>
        <Encabezado titulo={classroom.name} volver={{ href: '/teacher/classrooms', nombre: 'Mis clases' }} detalle={[classroom.subject_area, classroom.grade_level, !classroom.is_active ? 'Archivada' : null].filter(Boolean).join(' · ') || undefined}>
          <p className="text-sm text-fg-muted">
            Código de la clase <code className="ml-1 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1 font-mono text-base font-semibold text-primary-text">{classroom.join_code}</code>
          </p>
        </Encabezado>
        {classroom.description && <p className="mt-1 text-sm text-fg-muted">{classroom.description}</p>}
      </div>

      <ClassroomTabs classroomId={classroom.id} pendingReview={pendingReview ?? 0} />

      <div>{children}</div>
    </div>
  );
}
