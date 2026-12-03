// Las notas del recorrido de TODA la clase, para el profesor. Se calculan con la misma funcion que usa el estudiante (buildCourseView), asi que ambos ven los mismos numeros.
//   - `db`    = cliente con la SESION del profesor: la RLS decide que ve (plan, enlaces e intentos de evaluacion de SUS clases).
//   - `admin` = cliente de servicio, solo para lesson_attempts (no tiene permisos para el navegador). Quien llama YA comprobo que la clase es del profesor; se filtra por sus
//               estudiantes y por los modulos enlazados.

import { parseBlueprint } from './parse';
import type { Link } from './links';
import { buildCourseView } from './studentView';

export interface ExamCell {
  score: number | null;
  attempts: number;
}

export interface StudentGradeRow {
  studentId: string;
  // Nota del curso sobre lo calificado hasta ahora (la que el estudiante ve como «Tu nota hasta ahora»). null = nada calificado.
  grade: number | null;
  mastered: number;
  modules: number;
  periods: ExamCell[];
  final: ExamCell;
}

export type ClassGrades =
  | { status: 'noPlan' }
  | { status: 'unreadable' }
  | { status: 'unavailable' } // no se pudieron leer los intentos: mejor no mostrar notas incompletas
  | { status: 'ok'; periodNames: string[]; rows: StudentGradeRow[] };

const PAGE = 1000;
const validScore = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;

// PostgREST corta en 1000 filas: se lee por paginas. null = fallo la lectura.
async function readAll<T>(query: () => any): Promise<T[] | null> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query().range(from, from + PAGE - 1);
    if (error) return null;
    out.push(...((data ?? []) as T[]));
    if ((data ?? []).length < PAGE) return out;
  }
}

export async function loadClassGrades(args: { db: any; admin: any | null; classroomId: string; studentIds: string[] }): Promise<ClassGrades> {
  const { db, admin, classroomId, studentIds } = args;

  const { data: bps, error: bpErr } = await db.from('course_blueprints').select('id, doc').eq('classroom_id', classroomId).eq('status', 'published').limit(1);
  if (bpErr) return { status: 'unavailable' };
  if (!bps || bps.length === 0) return { status: 'noPlan' };
  const parsed = parseBlueprint(bps[0].doc);
  if (!parsed.ok) return { status: 'unreadable' };

  const { data: linkRows, error: linkErr } = await db.from('blueprint_module_links').select('node_id, content_module_id').eq('blueprint_id', bps[0].id);
  const { data: mods, error: modErr } = await db.from('content_modules').select('id, is_active').eq('classroom_id', classroomId);
  if (linkErr || modErr) return { status: 'unavailable' };
  const active = new Set(((mods ?? []) as { id: string; is_active: boolean | null }[]).filter((m) => m.is_active !== false).map((m) => m.id));
  const links: Link[] = ((linkRows ?? []) as { node_id: string; content_module_id: string }[])
    .map((r) => ({ nodeId: r.node_id, moduleId: r.content_module_id }))
    .filter((l) => active.has(l.moduleId));

  let lessons: { student_id: string; module_id: string; score_percent: number | null }[] = [];
  let exams: { student_id: string; kind: string; period_id: string | null; score_percent: number | string | null }[] = [];
  if (studentIds.length > 0) {
    if (links.length > 0) {
      if (!admin) return { status: 'unavailable' };
      const moduleIds = Array.from(new Set(links.map((l) => l.moduleId)));
      const rows = await readAll<(typeof lessons)[number]>(() =>
        admin.from('lesson_attempts').select('student_id, module_id, score_percent').eq('status', 'finished').in('student_id', studentIds).in('module_id', moduleIds).order('finished_at', { ascending: true }).order('id'),
      );
      if (!rows) return { status: 'unavailable' };
      lessons = rows;
    }
    const rows = await readAll<(typeof exams)[number]>(() =>
      db.from('exam_attempts').select('student_id, kind, period_id, score_percent').eq('blueprint_id', bps[0].id).in('student_id', studentIds).order('attempt_number', { ascending: true }).order('id'),
    );
    if (!rows) return { status: 'unavailable' };
    exams = rows;
  }

  const periodNames = parsed.blueprint.periods.slice().sort((a, b) => a.order - b.order).map((p) => p.name);

  const rows = studentIds.map((studentId): StudentGradeRow => {
    const moduleAttempts = new Map<string, number[]>();
    for (const r of lessons) {
      if (r.student_id !== studentId || !validScore(r.score_percent)) continue;
      moduleAttempts.set(r.module_id, [...(moduleAttempts.get(r.module_id) ?? []), r.score_percent]);
    }
    const periodExamAttempts = new Map<string, number[]>();
    const finalExamAttempts: number[] = [];
    for (const e of exams) {
      if (e.student_id !== studentId || e.score_percent === null) continue;
      const s = Number(e.score_percent);
      if (!validScore(s)) continue;
      if (e.kind === 'final') finalExamAttempts.push(s);
      else if (e.kind === 'period' && e.period_id) periodExamAttempts.set(e.period_id, [...(periodExamAttempts.get(e.period_id) ?? []), s]);
    }
    const view = buildCourseView({ plan: parsed.blueprint, links, moduleAttempts, periodExamAttempts, finalExamAttempts });
    return {
      studentId,
      grade: view.grade.average,
      mastered: view.totals.mastered,
      modules: view.totals.modules,
      periods: view.periods.map((p) => ({ score: p.exam.score, attempts: p.exam.attempts })),
      final: { score: view.finalExam.score, attempts: view.finalExam.attempts },
    };
  });

  return { status: 'ok', periodNames, rows };
}
