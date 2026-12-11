import { redirect } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, BookOpen, CheckCircle2, ClipboardCheck, Plus, Target, UserCheck, Users } from 'lucide-react';
import { createServerSupabase } from '@/lib/supabase/server';
import { profileStreak } from '@/lib/streak/status';
import { buildAlerts, buildClassReport, isDemoClass, INACTIVE_DAYS } from '@/lib/teacher/attention';
import { loadClassInput } from '@/lib/teacher/attentionLoad';
import { classPath } from '@/lib/teacher/classNav';
import AlertList from './AlertList';
import { Cifra, Encabezado, Seccion } from '@/components/soi/Pagina';
import InsightsPanel from './InsightsPanel';
import ProcesoClase from './ProcesoClase';
import { procesoDeClase } from '@/lib/teacher/proceso';
import { ActivityBars, TopicBars } from './charts';

// El inicio del profesor: que necesita su atencion hoy y los datos que lo explican. Todo se lee con su sesion (RLS).
// Las clases de ejemplo o de pruebas NUNCA se suman con las reales: se miran eligiendolas.
export default async function TeacherDashboardPage({ searchParams }: { searchParams?: { clase?: string } }) {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: rows, error } = await supabase.from('classrooms').select('id, name, join_code, is_active').eq('teacher_id', user.id).order('created_at', { ascending: false });
  if (error) return <LoadError />;
  const classes = (rows ?? []).filter((c) => c.is_active !== false).map((c) => ({ id: c.id, name: c.name ?? 'Clase', joinCode: c.join_code }));

  if (classes.length === 0) {
    return (
      <div className="text-center py-20">
        <BookOpen aria-hidden="true" className="w-16 h-16 text-fg-muted mx-auto mb-4" />
        <h1 className="text-xl font-semibold text-fg mb-2">Aún no tienes clases activas</h1>
        <p className="text-fg-muted mb-6">Crea tu primera clase para empezar.</p>
        <Link href="/teacher/classrooms/new" className="inline-flex min-h-[44px] items-center gap-2 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold">
          <Plus aria-hidden="true" className="w-4 h-4" /> Crear clase
        </Link>
      </div>
    );
  }

  const real = classes.filter((c) => !isDemoClass(c.name));
  const selected = classes.find((c) => c.id === searchParams?.clase) ?? null;
  const scope = selected ? [selected] : real.length ? real : classes;
  const single = scope.length === 1 ? scope[0] : null;

  let loaded: Awaited<ReturnType<typeof loadClassInput>>[];
  try {
    loaded = await Promise.all(scope.map((c) => loadClassInput(supabase, c)));
  } catch (e) {
    console.warn('[teacher/dashboard]', e instanceof Error ? e.message : e);
    return <LoadError />;
  }

  const now = new Date();
  const reports = loaded.map((l) => buildClassReport(l.input, now));
  // Con una sola clase elegida, los temas llevan el nombre del concepto; si no se puede leer, se usa la etiqueta.
  const conceptos = single ? (await supabase.from('classroom_concepts').select('tag, label').eq('classroom_id', single.id)).data : null;
  const procesos = loaded.map((l) => procesoDeClase(l.input, now, new Map((conceptos ?? []).map((c: { tag: string; label: string }) => [c.tag, c.label]))));
  const truncated = loaded.some((l) => l.truncated);

  const hardestIds = reports.flatMap((r) => r.topics.filter((t) => t.weak).flatMap((t) => t.hardest.map((q) => q.questionId)));
  const { data: questions } = hardestIds.length ? await supabase.from('lesson_questions').select('id, q').in('id', hardestIds) : { data: [] };
  const alerts = buildAlerts(reports, new Map((questions ?? []).map((q) => [q.id, q.q])));

  // Una persona en dos clases cuenta una vez; esta activa si lo esta en alguna.
  const studentIds = Array.from(new Set(loaded.flatMap((l) => l.input.students.map((s) => s.id))));
  const idle = (id: string) => loaded.every((l, i) => !l.input.students.some((s) => s.id === id) || reports[i].inactive.some((p) => p.id === id));
  const active = studentIds.filter((id) => !idle(id)).length;
  const answers = reports.reduce((s, r) => s + r.answers, 0);
  const accuracy = answers ? Math.round(reports.reduce((s, r) => s + (r.accuracyPct ?? 0) * r.answers, 0) / answers) : null;
  const pending = reports.reduce((s, r) => s + r.pendingReview, 0);

  // Rachas REALES (la guardada queda vieja si el estudiante lleva dias sin estudiar).
  const { data: profiles } = studentIds.length ? await supabase.from('profiles').select('id, full_name, username, streak_days, last_activity_date, timezone').in('id', studentIds) : { data: [] };
  const streaks = (profiles ?? [])
    .map((p) => ({ id: p.id, name: p.full_name || p.username, days: profileStreak(p).streak }))
    .filter((p) => p.days > 0)
    .sort((a, b) => b.days - a.days)
    .slice(0, 3);

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <Encabezado titulo="Panel del profesor" detalle="Qué necesita tu atención y los datos que lo explican." />
        <nav aria-label="Clases que se muestran" className="flex flex-wrap gap-2">
          {real.length > 1 && <Chip href="/teacher/dashboard" active={!selected} label={`Todas mis clases (${real.length})`} />}
          {classes.map((c) => (
            <Chip key={c.id} href={`/teacher/dashboard?clase=${c.id}`} active={single?.id === c.id} label={c.name} demo={isDemoClass(c.name)} />
          ))}
        </nav>
        {scope.some((c) => isDemoClass(c.name)) && (
          <p className="text-sm text-fg-muted">Estás viendo datos de ejemplo o de prueba: no se mezclan con tus clases reales.</p>
        )}
        {truncated && <p role="status" className="text-sm text-accent-text">Hay demasiadas respuestas para leerlas todas: las cifras usan las más recientes.</p>}
      </div>

      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Cifra icono={Users} titulo="Estudiantes" valor={studentIds.length} />
        <Cifra icono={UserCheck} tono="verde" titulo={`Activos en ${INACTIVE_DAYS} días`} valor={active} detalle={studentIds.length ? `de ${studentIds.length}` : undefined} />
        <Cifra icono={Target} tono={accuracy !== null && accuracy < 60 ? 'rojo' : 'verde'} titulo="Aciertos" valor={accuracy === null ? '—' : `${accuracy} %`} detalle={answers ? `${answers} preguntas respondidas` : 'sin respuestas aún'} />
        <Cifra icono={ClipboardCheck} tono={pending ? 'ambar' : 'azul'} titulo="Preguntas por revisar" valor={pending} />
      </dl>

      <section aria-labelledby="atencion" className="space-y-3">
        <h2 id="atencion" className="text-lg font-semibold text-fg">
          Qué necesita tu atención hoy
        </h2>
        {alerts.length === 0 ? (
          <p className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-4 text-sm text-fg">
            <CheckCircle2 aria-hidden="true" className="w-5 h-5 text-success" />
            {studentIds.length === 0 ? 'Todavía no hay estudiantes inscritos.' : 'Nada urgente por ahora.'}
          </p>
        ) : (
          <AlertList alerts={alerts} showClass={!single} />
        )}
      </section>

      {single ? (
        <>
          <ProcesoClase proceso={procesos[0]} />
          {reports[0].topics.some((t) => t.weak) && <InsightsPanel key={single.id} classroomId={single.id} className={single.name} />}
          <div className="grid gap-4 lg:grid-cols-2">
            <Seccion titulo="Aciertos por tema">
              <TopicBars topics={reports[0].topics} />
            </Seccion>
            <Seccion titulo="Actividad de las últimas dos semanas" className="self-start">
              <ActivityBars activity={reports[0].activity} />
            </Seccion>
          </div>
        </>
      ) : (
        <section aria-labelledby="clases" className="space-y-3">
          <h2 id="clases" className="text-lg font-semibold text-fg">
            Tus clases
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {reports.map((r, i) => (
              <li key={r.id}>
                <Link href={`/teacher/dashboard?clase=${r.id}`} className="block h-full rounded-2xl border border-line bg-surface shadow-card p-4 transition hover:border-line-strong motion-reduce:transition-none">
                  <span className="block text-sm font-semibold text-fg">{r.name}</span>
                  <span className="block mt-1 text-sm text-fg-muted">
                    {r.students} estudiantes · {r.activeStudents} activos · {r.accuracyPct === null ? 'sin respuestas' : `${r.accuracyPct} % de aciertos`}
                  </span>
                  {procesos[i].conDatos > 0 && (
                    <span className="block mt-1 text-sm text-fg-muted">
                      Al primer intento {procesos[i].inicial} % → ahora <b className="text-fg">{procesos[i].dominio} %</b> · {procesos[i].atascados} se atascan · {procesos[i].pocos} practican poco
                    </span>
                  )}
                  <span className="block mt-2 text-sm font-semibold text-primary-text">Ver detalle y pedir ideas a la IA</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Seccion titulo="Rachas más largas" className="self-start">
          {streaks.length === 0 ? (
            <p className="text-sm text-fg-muted">Aún nadie tiene una racha activa.</p>
          ) : (
            <ol className="divide-y divide-line">
              {streaks.map((s) => (
                <li key={s.id}>
                  <Link href={`/teacher/students/${s.id}`} className="flex min-h-[44px] items-center gap-3 text-sm text-fg">
                    <span className="flex-1 min-w-0 truncate">{s.name}</span>
                    <span className="tabular-nums font-semibold">{s.days} días seguidos</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Seccion>

        <Seccion titulo="Accesos rápidos" className="self-start">
          {single && (
            <p className="mb-3 text-sm text-fg-muted">
              Código para unirse a {single.name}: <code className="font-mono font-semibold text-primary-text">{single.joinCode}</code>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {single && <QuickLink href={classPath(single.id, 'resumen')} label="Abrir la clase" />}
            <QuickLink href="/teacher/classrooms" label="Mis clases" />
            <QuickLink href="/teacher/students" label="Estudiantes" />
            <QuickLink href="/teacher/content/new" label="Crear módulo" />
          </div>
        </Seccion>
      </div>
    </div>
  );
}

function LoadError() {
  // Si algo falla no se muestran ceros que parezcan ciertos.
  return (
    <p role="alert" className="flex items-start gap-2 rounded-2xl bg-danger/10 border border-danger/30 p-4 text-sm text-danger">
      <AlertCircle aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" /> No pudimos cargar el panel. Recarga la página.
    </p>
  );
}

function Chip({ href, active, label, demo }: { href: string; active: boolean; label: string; demo?: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'true' : undefined}
      className={`inline-flex min-h-[44px] items-center gap-2 px-3.5 rounded-xl border text-sm font-semibold transition motion-reduce:transition-none ${active ? 'bg-primary text-on-primary border-primary' : 'bg-surface border-line text-fg-muted hover:text-fg'}`}
    >
      {label}
      {demo && <span className="text-[11px] uppercase tracking-wide px-1.5 py-0.5 rounded-full border border-current">ejemplo</span>}
    </Link>
  );
}

function QuickLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex min-h-[44px] items-center px-3 rounded-lg border border-line-strong bg-surface-2 text-sm font-semibold text-fg transition hover:border-primary/50 motion-reduce:transition-none">
      {label}
    </Link>
  );
}
