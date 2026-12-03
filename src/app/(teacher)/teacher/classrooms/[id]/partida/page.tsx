import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase/server';
import { parseAnalysis } from '@/lib/courseSources/analysis';
import type { SourceKind } from '@/lib/courseSources/types';
import PartidaClient, { type StoredSource } from './PartidaClient';

// Punto de partida: guia de la asignatura y examen final. Se LEE con la sesion del profesor (RLS de la migracion 129) y se escribe por /api/course-sources.
export default async function PartidaPage({ params }: { params: { id: string } }) {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: classroom } = await supabase.from('classrooms').select('id').eq('id', params.id).eq('teacher_id', user.id).maybeSingle();
  if (!classroom) redirect('/teacher/classrooms');

  const db: any = supabase;
  const { data: rows, error } = await db.from('course_sources').select('kind, filename, analysis, confirmed_at').eq('classroom_id', params.id);
  const pick = (kind: SourceKind): StoredSource | null => {
    const r = ((rows ?? []) as { kind: string; filename: string; analysis: unknown; confirmed_at: string | null }[]).find((x) => x.kind === kind);
    const analysis = r ? parseAnalysis(kind, r.analysis) : null;
    return r && analysis ? { filename: r.filename, analysis, confirmed: !!r.confirmed_at } : null;
  };

  return <PartidaClient classroomId={params.id} guide={pick('guide')} exam={pick('final_exam')} tableMissing={!!error} />;
}
