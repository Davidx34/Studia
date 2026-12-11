// «Que necesita tu atencion hoy»: avisos del profesor, cada uno con los datos que lo sustentan. Puro: sin red ni reloj propio.
// Regla comun con el dominio: de cada pregunta cuenta la ULTIMA respuesta del estudiante (lo que todavia no sabe, no lo que fallo una vez).
// Con pocos datos no se avisa: un porcentaje sobre dos respuestas no dice nada.

export const INACTIVE_DAYS = 7;
export const TOPIC_MIN_ANSWERS = 10;
export const TOPIC_MIN_STUDENTS = 3;
export const TOPIC_ERROR_PCT = 35;
export const STRUGGLING_MIN_ANSWERS = 8;
export const STRUGGLING_ACCURACY_PCT = 60;
export const ACTIVITY_DAYS = 14;
const DAY = 86_400_000;

const DEMO_NAME = /^\s*\[(demo|carga)\]/i;
/** Clases de ejemplo o de pruebas de carga: no se mezclan con las reales. */
export const isDemoClass = (name: string): boolean => DEMO_NAME.test(name ?? '');

export interface AttemptIn {
  student_id: string;
  module_id: string;
  question_id: string;
  was_correct: boolean;
  attempted_at: string;
  concept_tag?: string | null;
}

export interface ClassInput {
  id: string;
  name: string;
  students: { id: string; name: string }[];
  modules: { id: string; title: string }[]; // en el orden del mapa
  attempts: AttemptIn[];
  progressSeen: { student_id: string; at: string | null }[];
  pendingReview: number;
  failedMaterials: number;
}

export interface TopicStat {
  moduleId: string;
  title: string;
  answers: number;
  wrong: number;
  errorPct: number;
  students: number;
  weak: boolean;
  // Preguntas que mas se fallan, para mostrarlas como evidencia.
  hardest: { questionId: string; wrong: number; answers: number }[];
}

export interface PersonRef {
  id: string;
  name: string;
  detail: string;
}

export interface ClassReport {
  id: string;
  name: string;
  students: number;
  activeStudents: number;
  answers: number;
  accuracyPct: number | null;
  pendingReview: number;
  failedMaterials: number;
  topics: TopicStat[];
  inactive: PersonRef[];
  struggling: PersonRef[];
  activity: { day: string; answers: number }[]; // ultimos ACTIVITY_DAYS, del mas viejo al de hoy
}

export type AlertKind = 'review' | 'topic' | 'struggling' | 'inactive' | 'material';

export interface Alert {
  id: string;
  kind: AlertKind;
  classId: string;
  className: string;
  title: string;
  evidence: string;
  items: { label: string; detail?: string; href?: string }[];
  href: string;
  action: string;
}

const pct = (part: number, total: number): number => Math.round((100 * part) / total);
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function latestAnswers(attempts: AttemptIn[]): AttemptIn[] {
  const last = new Map<string, AttemptIn>();
  for (const a of attempts) {
    const key = `${a.student_id}|${a.question_id}`;
    const prev = last.get(key);
    if (!prev || Date.parse(a.attempted_at) > Date.parse(prev.attempted_at)) last.set(key, a);
  }
  return Array.from(last.values());
}

export function buildClassReport(input: ClassInput, now: Date): ClassReport {
  const enrolled = new Set(input.students.map((s) => s.id));
  const modules = new Set(input.modules.map((m) => m.id));
  const attempts = input.attempts.filter((a) => enrolled.has(a.student_id) && modules.has(a.module_id));
  const latest = latestAnswers(attempts);

  const topics: TopicStat[] = input.modules.flatMap((m) => {
    const rows = latest.filter((a) => a.module_id === m.id);
    if (rows.length === 0) return [];
    const wrong = rows.filter((a) => !a.was_correct).length;
    const students = new Set(rows.map((a) => a.student_id)).size;
    const byQuestion = new Map<string, { wrong: number; answers: number }>();
    for (const a of rows) {
      const q = byQuestion.get(a.question_id) ?? { wrong: 0, answers: 0 };
      q.answers++;
      if (!a.was_correct) q.wrong++;
      byQuestion.set(a.question_id, q);
    }
    const errorPct = pct(wrong, rows.length);
    return [
      {
        moduleId: m.id,
        title: m.title,
        answers: rows.length,
        wrong,
        errorPct,
        students,
        weak: rows.length >= TOPIC_MIN_ANSWERS && students >= TOPIC_MIN_STUDENTS && errorPct >= TOPIC_ERROR_PCT,
        hardest: Array.from(byQuestion, ([questionId, v]) => ({ questionId, ...v }))
          .filter((q) => q.wrong > 0)
          .sort((a, b) => b.wrong - a.wrong || b.wrong / b.answers - a.wrong / a.answers)
          .slice(0, 3),
      },
    ];
  });

  // Ultima actividad en ESTA clase: respuestas y progreso de sus modulos.
  const seen = new Map<string, number>();
  const note = (student: string, at: string | null) => {
    const t = at ? Date.parse(at) : NaN;
    if (!Number.isNaN(t) && t > (seen.get(student) ?? 0)) seen.set(student, t);
  };
  for (const a of attempts) note(a.student_id, a.attempted_at);
  for (const p of input.progressSeen) note(p.student_id, p.at);

  const daysSince = (id: string): number | null => {
    const t = seen.get(id);
    return t ? Math.max(0, Math.floor((now.getTime() - t) / DAY)) : null;
  };

  const inactive = input.students
    .map((s) => ({ s, days: daysSince(s.id) }))
    .filter((x) => x.days === null || x.days >= INACTIVE_DAYS)
    .sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity))
    .map(({ s, days }) => ({ id: s.id, name: s.name, detail: days === null ? 'sin actividad en esta clase' : `hace ${plural(days, 'día', 'días')}` }));

  const struggling = input.students
    .map((s) => {
      const rows = latest.filter((a) => a.student_id === s.id);
      return { s, total: rows.length, right: rows.filter((a) => a.was_correct).length };
    })
    .filter((x) => x.total >= STRUGGLING_MIN_ANSWERS && pct(x.right, x.total) < STRUGGLING_ACCURACY_PCT)
    .sort((a, b) => a.right / a.total - b.right / b.total)
    .map(({ s, total, right }) => ({ id: s.id, name: s.name, detail: `acierta ${right} de ${total}` }));

  // Dias en UTC: es una tendencia, no un registro exacto.
  const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);
  const perDay = new Map<string, number>();
  for (const a of attempts) {
    const k = dayKey(Date.parse(a.attempted_at));
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  const activity = Array.from({ length: ACTIVITY_DAYS }, (_, i) => {
    const day = dayKey(now.getTime() - (ACTIVITY_DAYS - 1 - i) * DAY);
    return { day, answers: perDay.get(day) ?? 0 };
  });

  return {
    id: input.id,
    name: input.name,
    students: input.students.length,
    activeStudents: input.students.length - inactive.length,
    answers: latest.length,
    accuracyPct: latest.length ? pct(latest.filter((a) => a.was_correct).length, latest.length) : null,
    pendingReview: input.pendingReview,
    failedMaterials: input.failedMaterials,
    topics,
    inactive,
    struggling,
    activity,
  };
}

const ORDER: Record<AlertKind, number> = { review: 0, topic: 1, struggling: 2, inactive: 3, material: 4 };

/** Avisos de una o varias clases, primero lo que bloquea a los estudiantes y despues lo que conviene reforzar. */
export function buildAlerts(reports: ClassReport[], questionText: Map<string, string> = new Map()): Alert[] {
  const alerts: Alert[] = [];
  for (const r of reports) {
    const base = `/teacher/classrooms/${r.id}`;
    const common = { classId: r.id, className: r.name };
    if (r.pendingReview > 0) {
      alerts.push({
        ...common,
        id: `${r.id}:review`,
        kind: 'review',
        title: plural(r.pendingReview, 'pregunta espera tu decisión', 'preguntas esperan tu decisión'),
        evidence: 'Hasta que las apruebes o rechaces, tus estudiantes no las ven.',
        items: [],
        href: `${base}/review`,
        action: 'Revisar',
      });
    }
    for (const t of r.topics.filter((x) => x.weak)) {
      alerts.push({
        ...common,
        id: `${r.id}:topic:${t.moduleId}`,
        kind: 'topic',
        title: `«${t.title}» se está fallando`,
        evidence: `${t.errorPct} % de error: ${t.wrong} de ${t.answers} respuestas mal, de ${plural(t.students, 'estudiante', 'estudiantes')}.`,
        items: t.hardest.map((q) => ({ label: questionText.get(q.questionId) ?? 'Pregunta', detail: `fallada ${q.wrong} de ${q.answers}` })),
        href: `${base}/progress`,
        action: 'Ver progreso',
      });
    }
    if (r.struggling.length > 0) {
      alerts.push({
        ...common,
        id: `${r.id}:struggling`,
        kind: 'struggling',
        title: plural(r.struggling.length, 'estudiante necesita apoyo', 'estudiantes necesitan apoyo'),
        evidence: `Menos del ${STRUGGLING_ACCURACY_PCT} % de aciertos, contando la última respuesta a cada pregunta.`,
        items: r.struggling.map((p) => ({ label: p.name, detail: p.detail, href: `/teacher/students/${p.id}` })),
        href: `${base}/progress`,
        action: 'Ver progreso',
      });
    }
    if (r.inactive.length > 0) {
      alerts.push({
        ...common,
        id: `${r.id}:inactive`,
        kind: 'inactive',
        title: plural(r.inactive.length, 'estudiante sin actividad', 'estudiantes sin actividad'),
        evidence: `${INACTIVE_DAYS} días o más sin responder nada en esta clase.`,
        items: r.inactive.map((p) => ({ label: p.name, detail: p.detail, href: `/teacher/students/${p.id}` })),
        href: `${base}/students`,
        action: 'Ver estudiantes',
      });
    }
    if (r.failedMaterials > 0) {
      alerts.push({
        ...common,
        id: `${r.id}:material`,
        kind: 'material',
        title: plural(r.failedMaterials, 'material no se pudo leer', 'materiales no se pudieron leer'),
        evidence: 'La IA no puede crear preguntas a partir de un material que no leyó.',
        items: [],
        href: `${base}/materials`,
        action: 'Ver materiales',
      });
    }
  }
  return alerts.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
}
