// Graficas del panel: el valor siempre escrito (nunca solo color). Sin librerias.
import { AlertTriangle } from 'lucide-react';
import type { ClassReport } from '@/lib/teacher/attention';

export function TopicBars({ topics }: { topics: ClassReport['topics'] }) {
  if (topics.length === 0) return <p className="text-sm text-fg-muted">Aún no hay respuestas en los módulos de esta clase.</p>;
  return (
    <ul className="space-y-3">
      {topics.map((t) => {
        const ok = 100 - t.errorPct;
        return (
          <li key={t.moduleId} title={`${t.title}: ${t.answers - t.wrong} de ${t.answers} respuestas bien, ${t.students} estudiantes`}>
            <div className="flex items-baseline gap-2 text-sm">
              <span className="flex-1 min-w-0 text-fg">{t.title}</span>
              {t.weak && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-fg">
                  <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5 text-accent-text" /> Reforzar
                </span>
              )}
              <span className="tabular-nums font-semibold text-fg">{ok} %</span>
            </div>
            <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-surface-2 overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${ok}%`, background: `rgb(var(--c-d${ok < 60 ? 1 : ok < 80 ? 2 : 4}))` }} />
            </div>
            <p className="mt-0.5 text-xs text-fg-muted">
              {t.answers - t.wrong} de {t.answers} bien · {t.students} {t.students === 1 ? 'estudiante' : 'estudiantes'}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

const shortDay = (day: string): string => `${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`;

export function ActivityBars({ activity }: { activity: ClassReport['activity'] }) {
  const max = Math.max(...activity.map((a) => a.answers), 0);
  const total = activity.reduce((s, a) => s + a.answers, 0);
  if (total === 0) return <p className="text-sm text-fg-muted">Sin respuestas en los últimos {activity.length} días.</p>;
  return (
    <figure>
      <p className="text-xs text-fg-muted mb-2">
        {total} respuestas · el día más alto, {max}
      </p>
      <div aria-hidden="true" className="flex items-end gap-0.5 h-24 border-b border-line-strong">
        {activity.map((a) => (
          <div key={a.day} title={`${shortDay(a.day)}: ${a.answers} respuestas`} className="flex-1 h-full flex items-end">
            <div className="w-full rounded-t bg-primary" style={{ height: a.answers ? `${Math.max(4, (100 * a.answers) / max)}%` : 0 }} />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="flex justify-between mt-1 text-xs text-fg-muted">
        <span>{shortDay(activity[0].day)}</span>
        <span>{shortDay(activity[activity.length - 1].day)}</span>
      </div>
      <figcaption className="sr-only">Respuestas por día: {activity.map((a) => `${shortDay(a.day)}, ${a.answers}`).join('; ')}</figcaption>
    </figure>
  );
}
