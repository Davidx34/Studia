import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase/server';

// Lo que los estudiantes ESCRIBIERON (respuesta corta y completar), en evaluaciones y lecciones. Se lee con la sesion del profesor: la RLS solo le muestra lo de SUS clases.
const WRITTEN = ['short_answer', 'fill_blank'];
const LIMIT = 100;

interface Entry {
  key: string;
  studentId: string;
  at: string;
  question: string;
  answer: string;
  correct: boolean | null;
  byAi: boolean;
  origin: 'Evaluación' | 'Lección';
}

export default async function WrittenAnswersPage({ params }: { params: { id: string } }) {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: classroom } = await supabase.from('classrooms').select('id, name').eq('id', params.id).eq('teacher_id', user.id).maybeSingle();
  if (!classroom) redirect('/teacher/classrooms');

  const db: any = supabase;
  const { data: saved, error: savedError } = await db.from('exam_session_answers').select('session_id, student_id, answers, ai_accepted, created_at').eq('classroom_id', params.id).order('created_at', { ascending: false }).limit(LIMIT);
  const exams = (saved ?? []) as { session_id: string; student_id: string; answers: Record<string, string>; ai_accepted: string[]; created_at: string }[];

  const sessionIds = exams.map((e) => e.session_id);
  const questionIds = Array.from(new Set(exams.flatMap((e) => Object.keys(e.answers))));
  const [{ data: sessions }, { data: examQuestions }, { data: lessons }] = await Promise.all([
    sessionIds.length ? db.from('exam_sessions').select('id, results').in('id', sessionIds) : { data: [] },
    questionIds.length ? db.from('exam_questions').select('id, q').in('id', questionIds) : { data: [] },
    db.from('question_attempts').select('id, student_id, was_correct, answer_given, attempted_at, lesson_questions!inner(q, type)').eq('classroom_id', params.id).in('lesson_questions.type', WRITTEN).order('attempted_at', { ascending: false }).limit(LIMIT),
  ]);
  const results = new Map(((sessions ?? []) as { id: string; results: Record<string, boolean> | null }[]).map((s) => [s.id, s.results ?? {}]));
  const statements = new Map(((examQuestions ?? []) as { id: string; q: string }[]).map((q) => [q.id, q.q]));

  const entries: Entry[] = [
    ...exams.flatMap((e) =>
      Object.entries(e.answers).map(([qid, answer]) => ({
        key: `${e.session_id}-${qid}`,
        studentId: e.student_id,
        at: e.created_at,
        question: statements.get(qid) ?? 'Pregunta que ya no está en el banco',
        answer,
        correct: results.get(e.session_id)?.[qid] ?? null,
        byAi: e.ai_accepted.includes(qid),
        origin: 'Evaluación' as const,
      })),
    ),
    ...((lessons ?? []) as any[]).flatMap((a) =>
      typeof a.answer_given?.text === 'string'
        ? [{ key: a.id, studentId: a.student_id, at: a.attempted_at, question: a.lesson_questions.q, answer: a.answer_given.text, correct: a.was_correct, byAi: false, origin: 'Lección' as const }]
        : [],
    ),
  ].sort((x, y) => y.at.localeCompare(x.at));

  const studentIds = Array.from(new Set(entries.map((e) => e.studentId)));
  const { data: profiles } = studentIds.length ? await db.from('profiles').select('id, full_name, username').in('id', studentIds) : { data: [] };
  const names = new Map(((profiles ?? []) as { id: string; full_name: string | null; username: string | null }[]).map((p) => [p.id, p.full_name || p.username || 'Estudiante']));

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <Link href={`/teacher/classrooms/${params.id}/plan/examen`} className="text-sm text-primary underline underline-offset-2">
        ← Volver al banco de preguntas
      </Link>
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-fg">Respuestas escritas</h1>
        <p className="text-fg-muted">{classroom.name} · lo que tus estudiantes escribieron, de lo más reciente a lo más antiguo.</p>
      </header>
      {savedError && <p role="alert" className="rounded-xl border border-danger p-3 text-sm text-danger">Las respuestas de las evaluaciones no se pueden leer todavía (falta aplicar la migración 134).</p>}
      {entries.length === 0 ? (
        <p className="text-fg-muted">Todavía no hay respuestas escritas.</p>
      ) : (
        <ul className="space-y-3">
          {entries.map((e) => (
            <li key={e.key} className="space-y-1 rounded-xl border border-line p-3">
              <p className="text-sm text-fg-muted">
                {names.get(e.studentId) ?? 'Estudiante'} · {e.origin} · {new Date(e.at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' })}
              </p>
              <p className="text-sm text-fg-muted">{e.question}</p>
              <p className="whitespace-pre-wrap break-words text-fg">{e.answer}</p>
              {e.correct !== null && (
                <p className={`text-sm font-medium ${e.correct ? 'text-fg' : 'text-danger'}`}>
                  {e.correct ? 'Correcta' : 'Incorrecta'}
                  {e.byAi && ' · aceptada por la revisión de la IA'}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
