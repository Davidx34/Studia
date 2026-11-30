'use client';

// Generar el audio de un material con una o varias voces de IA. Va por tandas; si se cierra o Google frena, lo hecho queda guardado y se continua despues.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { AI_VOICES, completeVoices, type AiVoiceId, type AudioRow } from '@/lib/audiobook/aiVoices';

export default function AudioGenerator({ materialId }: { materialId: string }) {
  const [selected, setSelected] = useState<AiVoiceId[]>([AI_VOICES[0].id]);
  const [ready, setReady] = useState<Set<string>>(new Set());
  const [unavailable, setUnavailable] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const stopRef = useRef(false);

  const load = useCallback(async () => {
    const { data, error: e } = await (createClient() as any).from('material_audio').select('voice, block_index, total_blocks, title, content, storage_path, seconds').eq('material_id', materialId);
    if (e) setUnavailable(true);
    else setReady(new Set(completeVoices((data ?? []) as AudioRow[]).keys()));
  }, [materialId]);

  useEffect(() => {
    load();
    return () => {
      stopRef.current = true;
    };
  }, [load]);

  const generate = async () => {
    stopRef.current = false;
    setRunning(true);
    setError('');
    try {
      for (const voice of selected) {
        const name = voice;
        setProgress(`${name}: preparando…`);
        // Cada respuesta avanza al menos una parte o dice por que paro: no hay forma de quedarse dando vueltas.
        for (;;) {
          if (stopRef.current) return;
          const res = await fetch('/api/materials/audio', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ materialId, voice }) });
          const data = await res.json().catch(() => null);
          if (!res.ok || !data?.ok) {
            setError(data?.error ?? 'No se pudo generar el audio.');
            return;
          }
          setProgress(`${name}: parte ${data.done} de ${data.total}`);
          if (data.stopped === 'quota') {
            setError('Google frenó por límite de uso. Lo generado quedó guardado: vuelve a intentarlo más tarde.');
            return;
          }
          if (data.done >= data.total) break;
          if (data.stopped || data.generated === 0) {
            setError('No se pudo generar una parte. Lo anterior quedó guardado: inténtalo de nuevo.');
            return;
          }
        }
      }
      setProgress('Audio listo.');
    } catch {
      setError('Se perdió la conexión. Lo generado quedó guardado.');
    } finally {
      setRunning(false);
      load();
    }
  };

  if (unavailable) return <p className="text-xs text-fg-muted">El audio con IA aún no está activado en la base de datos (migración 105).</p>;

  return (
    <div className="rounded-xl border border-line bg-surface-2 p-3 space-y-2">
      <fieldset className="space-y-1" disabled={running}>
        <legend className="text-sm font-semibold text-fg">Voces del audiolibro</legend>
        <div className="flex flex-wrap gap-x-4">
          {AI_VOICES.map((v) => (
            <label key={v.id} className="inline-flex min-h-[44px] items-center gap-2 text-sm text-fg">
              <input
                type="checkbox"
                checked={selected.includes(v.id)}
                onChange={(e) => setSelected((s) => (e.target.checked ? [...s, v.id] : s.filter((x) => x !== v.id)))}
              />
              {v.label}
              {ready.has(v.id) && <span className="text-xs text-success">lista</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-fg-muted">El texto del material se envía a Google para crear la voz. Cada voz marcada es un audio aparte. Deja esta página abierta mientras se genera.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={generate} disabled={running || selected.length === 0} className="inline-flex min-h-[44px] items-center gap-2 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold disabled:opacity-50">
          {running && <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin motion-reduce:animate-none" />}
          {running ? 'Generando…' : 'Generar audio'}
        </button>
        {running && (
          <button type="button" onClick={() => (stopRef.current = true)} className="min-h-[44px] px-3 text-sm text-fg-muted underline">
            Detener
          </button>
        )}
        <span role="status" className="text-xs text-fg-muted">
          {progress}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
