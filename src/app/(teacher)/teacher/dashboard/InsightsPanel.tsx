'use client';

// La IA solo se consulta cuando el profesor lo pide. Lo que devuelve se muestra marcado como sugerencia, aparte de las cifras.
import { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import type { Insight } from '@/lib/teacher/insights';

export default function InsightsPanel({ classroomId, className }: { classroomId: string; className: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [insights, setInsights] = useState<Insight[] | null>(null);

  const ask = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/teacher/insights', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ classroomId }) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.insights) setError(data?.error ?? 'No pudimos pedir las sugerencias. Inténtalo de nuevo.');
      else setInsights(data.insights);
    } catch {
      setError('Sin conexión. Inténtalo de nuevo.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-primary/30 bg-primary/10 p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[12rem]">
          <p className="text-sm font-semibold text-fg">Ideas para reforzar · {className}</p>
          <p className="text-xs text-fg-muted">A la IA se le envían los temas y preguntas falladas, sin nombres ni datos de estudiantes.</p>
        </div>
        <button onClick={ask} disabled={loading} className="inline-flex min-h-[44px] items-center gap-2 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold transition hover:brightness-110 disabled:opacity-60 motion-reduce:transition-none">
          {loading ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin motion-reduce:animate-none" /> : <Sparkles aria-hidden="true" className="w-4 h-4" />}
          {loading ? 'Pensando…' : insights ? 'Pedir otras' : 'Pedir sugerencias a la IA'}
        </button>
      </div>

      <div aria-live="polite" className="space-y-3">
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {insights?.map((s) => (
          <article key={s.topic} className="rounded-xl border border-line bg-surface p-4 space-y-2">
            <h4 className="text-sm font-semibold text-fg">{s.topic}</h4>
            <dl className="space-y-2 text-sm">
              {[
                ['Posible dificultad', s.difficulty],
                ['Actividad de aula', s.activity],
                ['Pregunta para comprobar', s.question],
              ].map(([label, text]) => (
                <div key={label}>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{label}</dt>
                  <dd className="text-fg">{text}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
        {insights && <p className="text-xs text-fg-muted">Sugerencias generadas por IA: revísalas antes de usarlas.</p>}
      </div>
    </div>
  );
}
