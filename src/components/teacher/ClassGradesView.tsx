// Notas del recorrido por estudiante: nota del curso, modulos dominados, evaluacion de cada corte y evaluacion final.

import type { ClassGrades, ExamCell } from '@/lib/blueprint/classGrades';

const fmt = (n: number | null) => (n === null ? '—' : `${Math.round(n * 10) / 10} %`);
const attempts = (n: number) => (n === 0 ? 'sin presentar' : `${n} ${n === 1 ? 'intento' : 'intentos'}`);

const MESSAGES = {
  noPlan: 'Esta clase no tiene un plan de curso publicado. Las notas del recorrido aparecen cuando lo publiques.',
  unreadable: 'No pudimos leer el plan publicado de esta clase.',
  unavailable: 'No pudimos leer las notas en este momento. Intenta de nuevo.',
} as const;

function Exam({ cell }: { cell: ExamCell }) {
  return (
    <td className="px-3 py-2 align-top">
      <span className="font-semibold text-fg">{fmt(cell.score)}</span>
      <span className="block text-xs text-fg-muted">{attempts(cell.attempts)}</span>
    </td>
  );
}

export function ClassGradesView({ grades, names }: { grades: ClassGrades; names: Record<string, string> }) {
  if (grades.status !== 'ok') return <p className="rounded-xl border border-dashed border-line p-4 text-sm text-fg-muted">{MESSAGES[grades.status]}</p>;
  if (grades.rows.length === 0) return <p className="rounded-xl border border-dashed border-line p-4 text-sm text-fg-muted">Todavía no hay estudiantes inscritos.</p>;

  const rows = grades.rows.slice().sort((a, b) => (names[a.studentId] ?? '').localeCompare(names[b.studentId] ?? '', 'es'));
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">Son las mismas notas que ve cada estudiante en su recorrido. Cuentan lo calificado hasta ahora; en las evaluaciones, la nota es el promedio de los intentos.</p>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="min-w-full text-sm">
          <caption className="sr-only">Notas del curso por estudiante</caption>
          <thead>
            <tr className="border-b border-line text-left text-fg-muted">
              <th scope="col" className="px-3 py-2">Estudiante</th>
              <th scope="col" className="px-3 py-2">Nota del curso</th>
              <th scope="col" className="px-3 py-2">Módulos dominados</th>
              {grades.periodNames.map((n, i) => (
                <th key={i} scope="col" className="px-3 py-2">Evaluación {n}</th>
              ))}
              <th scope="col" className="px-3 py-2">Evaluación final</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.studentId} className="border-b border-line last:border-0">
                <th scope="row" className="px-3 py-2 text-left font-medium text-fg">{names[r.studentId] ?? 'Estudiante'}</th>
                <td className="px-3 py-2 font-semibold text-fg">{fmt(r.grade)}</td>
                <td className="px-3 py-2 text-fg">{r.mastered} de {r.modules}</td>
                {r.periods.map((p, i) => (
                  <Exam key={i} cell={p} />
                ))}
                <Exam cell={r.final} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
