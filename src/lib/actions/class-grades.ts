'use server';

// Server action: notas del recorrido de la clase para su profesor. Solo lectura.

import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase/server';
import { createAdminSupabase, hasServiceRoleKey } from '@/lib/supabase/admin';
import { loadClassGrades, type ClassGrades } from '@/lib/blueprint/classGrades';

export async function getClassGrades(classroomId: string): Promise<ClassGrades> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // La propiedad se comprueba ANTES de usar la llave de servicio.
  const { data: classroom } = await supabase.from('classrooms').select('id').eq('id', classroomId).eq('teacher_id', user.id).single();
  if (!classroom) return { status: 'unavailable' };

  try {
    const { data: enrollments, error } = await supabase.from('class_enrollments').select('student_id').eq('classroom_id', classroomId);
    if (error) return { status: 'unavailable' };
    const studentIds = (enrollments ?? []).map((e) => e.student_id as string);
    return await loadClassGrades({ db: supabase, admin: hasServiceRoleKey() ? createAdminSupabase() : null, classroomId, studentIds });
  } catch (e) {
    console.warn('[class-grades]', e instanceof Error ? e.message : e);
    return { status: 'unavailable' };
  }
}
