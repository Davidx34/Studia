'use client';

// El profesor entrega la guia (el camino) y el examen final (la meta), revisa lo que la IA entendio y lo confirma. Nada de esto lo ve un estudiante.

import { useState } from 'react';
import { CheckCircle2, Loader2, Lock, Target, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AUTO_GRADABLE, ITEM_TYPE_LABEL, SOURCE_LIMITS, type Analysis, type SourceKind } from '@/lib/courseSources/types';

export interface StoredSource {
  filename: string;
  analysis: Analysis;
  confirmed: boolean;
}

const INPUT = 'w-full min-h-[44px] rounded-xl border border-line-strong bg-surface-2 px-3 py-2 text-base text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const COPY: Record<SourceKind, { title: string; why: string }> = {
  guide: { title: '1. Guía de la asignatura', why: 'Dice qué temas se van a trabajar. Con ella la IA sabrá qué buscar en tus materiales.' },
  final_exam: { title: '2. Examen final', why: 'Es la meta del curso: de él saldrán los objetivos de cada periodo, semana y clase. Incluye las respuestas si las tienes.' },
};

export default function PartidaClient({ classroomId, guide, exam, tableMissing }: { classroomId: string; guide: StoredSource | null; exam: StoredSource | null; tableMissing: boolean }) {
  if (tableMissing) {
    return (
      <Card className="p-5">
        <p className="font-semibold text-fg">El punto de partida todavía no está disponible.</p>
        <p className="mt-1 text-sm text-fg-muted">Falta aplicar la migración 129 en la base de datos.</p>
      </Card>
    );
  }
  return (
    <div className="space-y-6">
      <header className="flex items-center gap-3">
        <Target aria-hidden="true" className="h-6 w-6 text-primary-text" />
        <h2 className="text-xl font-bold text-fg">Punto de partida</h2>
      </header>
      <Card className="border-line-strong p-4 text-sm text-fg-muted">
        <p>
          El curso se diseña <strong className="text-fg">desde el final</strong>: tu examen final define a dónde deben llegar los estudiantes y la guía marca el camino. De esos dos documentos saldrán los objetivos, el orden de los módulos y las
          evaluaciones.
        </p>
        <p className="mt-2">
          Por ahora este paso solo lee y guarda lo que confirmes; <strong className="text-fg">el plan del curso todavía no se genera a partir de aquí</strong>.
        </p>
        <p className="mt-2 flex items-start gap-2">
          <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Tus estudiantes no ven estos documentos. No los subas en «Materiales», porque esos sí son visibles.</span>
        </p>
      </Card>
      <SourceCard classroomId={classroomId} kind="guide" initial={guide} />
      <SourceCard classroomId={classroomId} kind="final_exam" initial={exam} />
    </div>
  );
}

function SourceCard({ classroomId, kind, initial }: { classroomId: string; kind: SourceKind; initial: StoredSource | null }) {
  const [source, setSource] = useState<StoredSource | null>(initial);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<null | 'read' | 'confirm'>(null);
  const [error, setError] = useState<string | null>(null);
  const copy = COPY[kind];

  const send = async (init: RequestInit): Promise<any | null> => {
    setError(null);
    try {
      const res = await fetch('/api/course-sources', { method: 'POST', ...init });
      const data = await res.json().catch(() => null);
      if (res.ok) return data;
      setError(data?.error ?? 'No se pudo completar. Intenta de nuevo.');
    } catch {
      setError('Sin conexión. Intenta de nuevo.');
    }
    return null;
  };

  const read = async () => {
    if (file && file.size > SOURCE_LIMITS.maxFileBytes) {
      setError('El archivo supera los 4 MB.');
      return;
    }
    const form = new FormData();
    form.set('classroomId', classroomId);
    form.set('kind', kind);
    if (file) form.set('file', file);
    else form.set('text', text);
    setBusy('read');
    const data = await send({ body: form });
    setBusy(null);
    if (data) setSource({ filename: data.filename, analysis: data.analysis, confirmed: false });
  };

  const confirm = async () => {
    if (!source) return;
    setBusy('confirm');
    const data = await send({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ classroomId, kind, analysis: source.analysis }) });
    setBusy(null);
    if (data) setSource({ ...source, confirmed: true });
  };

  const change = (analysis: Analysis) => setSource((s) => (s ? { ...s, analysis, confirmed: false } : s));
  const a = source?.analysis;
  const manual = a?.kind === 'final_exam' ? a.items.filter((i) => !AUTO_GRADABLE.includes(i.type)).length : 0;
  const noAnswer = a?.kind === 'final_exam' ? a.items.filter((i) => !i.answer).length : 0;

  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <div>
        <h3 className="text-lg font-semibold text-fg">{copy.title}</h3>
        <p className="text-sm text-fg-muted">{copy.why}</p>
      </div>

      <div className="space-y-3">
        <label className="block text-sm font-semibold text-fg">
          Archivo (PDF, Word o texto, hasta 4 MB)
          <input type="file" accept=".pdf,.docx,.txt,.md" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className={`${INPUT} mt-1`} />
        </label>
        <details>
          <summary className="min-h-[44px] cursor-pointer py-2 text-sm text-primary-text">O pega el texto</summary>
          <textarea aria-label={`Texto: ${copy.title}`} rows={6} value={text} onChange={(e) => setText(e.target.value)} className={INPUT} />
        </details>
        <Button onClick={read} disabled={busy !== null || (!file && !text.trim())}>
          {busy === 'read' && <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />}
          {busy === 'read' ? 'Leyendo… puede tardar un par de minutos' : source ? 'Reemplazar y volver a leer' : 'Leer documento'}
        </Button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
          {error}
        </p>
      )}

      {source && a && (
        <div className="space-y-3 border-t border-line pt-4">
          <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">
            Esto entendió la IA de «{source.filename}»: {a.kind === 'guide' ? `${a.topics.length} temas.` : `${a.items.length} preguntas.`} Revísalo, quita lo que sobre y confirma.
          </p>
          {a.models && a.models.length > 0 && (
            <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">
              Leído con {a.models.join(', ')}.
              {a.models.some((m) => m.endsWith('(respaldo)')) ? ' El modelo principal no respondió en alguna parte: revisa con más atención o vuelve a leerlo.' : ''}
            </p>
          )}
          {a.warnings.length > 0 && (
            <ul className="list-disc rounded-xl border border-line-strong bg-surface-2 p-3 pl-7 text-sm text-fg">
              {a.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {manual > 0 && <p className="text-sm text-fg">{manual} pregunta(s) son de desarrollo u otro formato: la app todavía no las califica sola.</p>}
          {noAnswer > 0 && <p className="text-sm text-fg">{noAnswer} pregunta(s) sin respuesta. La IA no las resuelve: escríbelas si puedes.</p>}

          {a.kind === 'guide' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {(['weeks', 'classesPerWeek'] as const).map((k) => (
                <label key={k} className="text-sm font-semibold text-fg">
                  {k === 'weeks' ? 'Semanas del curso' : 'Clases por semana'}
                  <input type="number" min={1} max={SOURCE_LIMITS[k]} value={a[k] ?? ''} onChange={(e) => change({ ...a, [k]: e.target.value ? Number(e.target.value) : null })} className={`${INPUT} mt-1`} />
                </label>
              ))}
            </div>
          )}

          <ol className="space-y-2">
            {a.kind === 'guide'
              ? a.topics.map((t, i) => (
                  <li key={`${t.title}-${i}`} className="flex items-start gap-2 rounded-xl border border-line p-3">
                    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <p className="font-semibold text-fg">{t.title}</p>
                      {t.detail && <p className="text-sm text-fg-muted">{t.detail}</p>}
                    </div>
                    <Remove label={`Quitar el tema ${i + 1}`} onClick={() => change({ ...a, topics: a.topics.filter((_, j) => j !== i) })} />
                  </li>
                ))
              : a.items.map((q, i) => (
                  <li key={`${q.quote}-${i}`} className="flex items-start gap-2 rounded-xl border border-line p-3">
                    <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
                      <p className="text-fg">
                        {i + 1}. {q.statement}
                      </p>
                      <p className="text-sm text-fg-muted">
                        {ITEM_TYPE_LABEL[q.type]}
                        {q.topic ? ` · ${q.topic}` : ''}
                      </p>
                      <input
                        aria-label={`Respuesta de la pregunta ${i + 1}`}
                        placeholder="Respuesta correcta"
                        maxLength={SOURCE_LIMITS.answer}
                        value={q.answer ?? ''}
                        onChange={(e) => change({ ...a, items: a.items.map((x, j) => (j === i ? { ...x, answer: e.target.value || null } : x)) })}
                        className={INPUT}
                      />
                    </div>
                    <Remove label={`Quitar la pregunta ${i + 1}`} onClick={() => change({ ...a, items: a.items.filter((_, j) => j !== i) })} />
                  </li>
                ))}
          </ol>

          {a.kind === 'guide' && <AddTopic onAdd={(title) => change({ ...a, topics: [...a.topics, { title, detail: '', quote: '' }] })} />}

          {source.confirmed ? (
            <p role="status" className="flex items-center gap-2 text-sm font-semibold text-success">
              <CheckCircle2 aria-hidden="true" className="h-4 w-4" /> Confirmado
            </p>
          ) : (
            <Button onClick={confirm} disabled={busy !== null}>
              {busy === 'confirm' ? 'Guardando…' : 'Confirmar'}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

function AddTopic({ onAdd }: { onAdd: (title: string) => void }) {
  const [title, setTitle] = useState('');
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) onAdd(title.trim());
        setTitle('');
      }}
    >
      <input aria-label="Tema que falta" placeholder="Agregar un tema que falte" maxLength={SOURCE_LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} className={INPUT} />
      <Button type="submit" variant="secondary" disabled={!title.trim()}>
        Agregar
      </Button>
    </form>
  );
}

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-fg-muted hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Trash2 aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}
