// Lee lo que necesita el panel para UNA clase, con la sesion del profesor (RLS). Quien llama ya comprobo que la clase es suya. Solo lectura.
import { fetchClassAttempts } from '@/lib/mastery/loadClass';
import type { ClassInput } from './attention';

export interface LoadedClass {
  input: ClassInput;
  truncated: boolean;
}

export async function loadClassInput(db: any, classroom: { id: string; name: string }): Promise<LoadedClass> {
  const head = { count: 'exact' as const, head: true };
  const ok = <T extends { error: any }>(r: T): T => {
    if (r.error) throw new Error(String(r.error.message ?? r.error));
    return r;
  };

  const [enrollments, modules, failed] = await Promise.all([
    db.from('class_enrollments').select('student_id').eq('classroom_id', classroom.id),
    db.from('content_modules').select('id, title, auto_generated, is_active').eq('classroom_id', classroom.id).order('order_index'),
    db.from('teaching_materials').select('id', head).eq('classroom_id', classroom.id).eq('processing_status', 'failed'),
  ]);
  ok(enrollments);
  ok(modules);
  ok(failed);

  const studentIds: string[] = (enrollments.data ?? []).map((e: any) => e.student_id);
  const allModuleIds: string[] = (modules.data ?? []).map((m: any) => m.id);
  // Los mismos modulos que ve el estudiante.
  const visible = (modules.data ?? []).filter((m: any) => m.auto_generated && m.is_active);

  const [profiles, progress, pending] = await Promise.all([
    studentIds.length ? db.from('profiles').select('id, full_name, username').in('id', studentIds) : { data: [], error: null },
    studentIds.length && allModuleIds.length ? db.from('student_progress').select('student_id, last_attempt_at').in('student_id', studentIds).in('module_id', allModuleIds) : { data: [], error: null },
    allModuleIds.length ? db.from('lesson_questions').select('id', head).in('module_id', allModuleIds).in('review_status', ['human_review', 'pending']) : { count: 0, error: null },
  ]);
  ok(profiles);
  ok(progress);
  ok(pending);

  const { rows, truncated } = studentIds.length ? await fetchClassAttempts(db, classroom.id) : { rows: [], truncated: false };

  return {
    truncated,
    input: {
      id: classroom.id,
      name: classroom.name,
      students: (profiles.data ?? []).map((p: any) => ({ id: p.id, name: p.full_name || p.username || 'Estudiante' })),
      modules: visible.map((m: any) => ({ id: m.id, title: m.title ?? 'Módulo' })),
      attempts: rows,
      progressSeen: (progress.data ?? []).map((p: any) => ({ student_id: p.student_id, at: p.last_attempt_at })),
      pendingReview: pending.count ?? 0,
      failedMaterials: failed.count ?? 0,
    },
  };
}
