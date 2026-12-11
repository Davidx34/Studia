import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerSupabase } from '@/lib/supabase/server';
import { AlertCircle, Target, UserCheck, Users } from 'lucide-react';
import { Cifra, Encabezado, TARJETA } from '@/components/soi/Pagina';

export default async function TeacherStudentsPage() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // Cargar estudiantes inscritos en cualquier clase del profesor
  const { data: enrollments } = await supabase
    .from('class_enrollments')
    .select('student_id')
    .eq('teacher_id', user.id);

  const studentIds = enrollments?.map((e) => e.student_id) || [];

  const { data: students } = await supabase
    .from('profiles')
    .select('*')
    .in('id', studentIds)
    .order('full_name', { ascending: true });

  // Conteo de módulos completados por estudiante
  const { data: progress } = await supabase
    .from('student_progress')
    .select('student_id, status, score')
    .in('student_id', studentIds);

  const progressMap = new Map<string, { completed: number; avgScore: number }>();
  for (const id of studentIds) {
    const p = progress?.filter((r) => r.student_id === id) || [];
    const completed = p.filter((r) => r.status === 'completed');
    const avgScore =
      completed.length > 0
        ? Math.round(
            completed.reduce((sum, r) => sum + (r.score || 0), 0) / completed.length
          )
        : 0;
    progressMap.set(id, { completed: completed.length, avgScore });
  }

  const today = new Date();

  const filas = (students ?? []).map((s) => {
    const stats = progressMap.get(s.id) || { completed: 0, avgScore: 0 };
    const dias = s.last_activity_date ? Math.max(0, Math.floor((today.getTime() - new Date(s.last_activity_date).getTime()) / 86_400_000)) : null;
    return { ...s, ...stats, dias, enRiesgo: dias === null || dias >= 3 };
  });
  const conNota = filas.filter((f) => f.completed > 0);
  const promedio = conNota.length ? Math.round(conNota.reduce((n, f) => n + f.avgScore, 0) / conNota.length) : null;
  const activos = filas.filter((f) => !f.enRiesgo).length;
  const cuando = (d: number | null) => (d === null ? 'Sin actividad' : d === 0 ? 'Hoy' : d === 1 ? 'Ayer' : `Hace ${d} días`);

  return (
    <div className="space-y-4">
      <Encabezado titulo="Estudiantes" detalle="Los inscritos en tus clases. Toca un nombre para ver su proceso." />
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Cifra icono={Users} titulo="Estudiantes" valor={filas.length} />
        <Cifra icono={UserCheck} tono="verde" titulo="Activos en 3 días" valor={activos} detalle={`de ${filas.length}`} />
        <Cifra icono={AlertCircle} tono={filas.length - activos ? 'ambar' : 'verde'} titulo="Sin practicar hace 3 días o más" valor={filas.length - activos} />
        <Cifra icono={Target} tono={promedio !== null && promedio < 60 ? 'rojo' : 'verde'} titulo="Promedio de módulos completos" valor={promedio ?? '—'} />
      </dl>

      {filas.length === 0 ? (
        <p className={`${TARJETA} p-6 text-center text-fg-muted`}>Todavía no hay estudiantes inscritos en tus clases.</p>
      ) : (
        <div className={`${TARJETA} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-fg-muted">
                <th scope="col" className="p-3 font-medium">Estudiante</th>
                <th scope="col" className="p-3 text-center font-medium">Módulos completos</th>
                <th scope="col" className="p-3 text-center font-medium">Promedio</th>
                <th scope="col" className="p-3 text-center font-medium">Última actividad</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <th scope="row" className="p-3 text-left font-normal">
                    <Link href={`/teacher/students/${f.id}`} className="font-semibold text-primary-text hover:underline">{f.full_name || f.username}</Link>
                    <span className="block text-xs text-fg-muted">@{f.username}</span>
                  </th>
                  <td className="p-3 text-center tabular-nums">{f.completed}</td>
                  <td className={`p-3 text-center font-semibold tabular-nums ${f.completed === 0 ? 'text-fg-muted' : f.avgScore < 60 ? 'text-danger' : ''}`}>{f.completed ? f.avgScore : '—'}</td>
                  <td className={`p-3 text-center ${f.enRiesgo ? 'font-semibold text-accent-text' : 'text-fg-muted'}`}>{cuando(f.dias)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
