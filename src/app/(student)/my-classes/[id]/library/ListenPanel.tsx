'use client';

// «Escuchar»: si el profesor genero audio con IA se ofrecen esas voces; si no (o si falta la tabla), lee la voz del navegador como siempre.
import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { completeVoices, voiceLabel, type AudioRow } from '@/lib/audiobook/aiVoices';
import { AudioBook } from './AudioBook';
import { AiPlayer } from './AiPlayer';

const BROWSER = 'navegador';

export function ListenPanel({ materialId, chunks }: { materialId: string; chunks: readonly { content: string }[] }) {
  const [rows, setRows] = useState<AudioRow[] | null>(null);
  const [choice, setChoice] = useState('');

  useEffect(() => {
    let alive = true;
    (createClient() as any)
      .from('material_audio')
      .select('voice, block_index, total_blocks, title, content, storage_path, seconds')
      .eq('material_id', materialId)
      .order('block_index')
      .then(({ data }: { data: AudioRow[] | null }) => {
        if (!alive) return;
        setRows(data ?? []);
        try {
          setChoice(localStorage.getItem('studia_audio_source') ?? '');
        } catch {
          setChoice('');
        }
      });
    return () => {
      alive = false;
    };
  }, [materialId]);

  const voices = useMemo(() => completeVoices(rows ?? []), [rows]);
  if (!rows) return <Loader2 aria-label="Preparando el audio" className="w-5 h-5 animate-spin motion-reduce:animate-none text-fg-muted" />;
  if (voices.size === 0) return <AudioBook materialId={materialId} chunks={chunks} />;

  const first = voices.keys().next().value as string;
  const source = choice === BROWSER || voices.has(choice) ? choice : first;

  return (
    <div className="space-y-3">
      <label className="block text-xs text-fg-muted">
        Quién lee
        <select
          value={source}
          onChange={(e) => {
            setChoice(e.target.value);
            try {
              localStorage.setItem('studia_audio_source', e.target.value);
            } catch {
              /* solo se pierde la preferencia */
            }
          }}
          className="mt-1 block w-full min-h-[44px] rounded-lg bg-surface-2 border border-line text-base text-fg px-2"
        >
          {Array.from(voices.keys()).map((v) => (
            <option key={v} value={v}>
              {voiceLabel(v)} · IA
            </option>
          ))}
          <option value={BROWSER}>Voz del navegador</option>
        </select>
      </label>
      {source === BROWSER ? <AudioBook materialId={materialId} chunks={chunks} /> : <AiPlayer key={source} materialId={materialId} parts={voices.get(source)!} />}
    </div>
  );
}
