'use client';

// Reproduce el audio generado con IA, parte por parte. Al ser archivos de audio, suelen seguir sonando con la pantalla bloqueada.
import { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { MathText } from '@/components/MathText';
import { AUDIO_BUCKET, type AudioRow } from '@/lib/audiobook/aiVoices';

const RATES = [0.75, 1, 1.25, 1.5];

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* solo se pierde la comodidad de recordar */
  }
};

export function AiPlayer({ materialId, parts }: { materialId: string; parts: readonly AudioRow[] }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const resume = useRef(false); // al cambiar de parte, seguir sonando
  const [urls, setUrls] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [error, setError] = useState('');
  const key = `studia_audio_ai_${materialId}`;

  // Los enlaces se piden todos de una vez: asi pasar de parte no espera a la red (en celular, esperar corta la reproduccion).
  useEffect(() => {
    let alive = true;
    setUrls(null);
    setError('');
    const saved = Number(read(key));
    setIndex(Number.isInteger(saved) && saved > 0 && saved < parts.length ? saved : 0);
    const savedRate = Number(read('studia_audio_rate'));
    setRate(RATES.includes(savedRate) ? savedRate : 1);
    createClient()
      .storage.from(AUDIO_BUCKET)
      .createSignedUrls(parts.map((p) => p.storage_path), 3 * 3600)
      .then(({ data, error: e }) => {
        if (!alive) return;
        if (e || !data || data.some((d) => !d.signedUrl)) setError('No pudimos abrir el audio. Vuelve a intentarlo.');
        else setUrls(data.map((d) => d.signedUrl as string));
      });
    return () => {
      alive = false;
    };
  }, [key, parts]);

  useEffect(() => {
    const el = audio.current;
    if (!el || !urls) return;
    el.playbackRate = rate;
    if (resume.current) {
      resume.current = false;
      el.play().catch(() => setPlaying(false));
    }
  }, [index, urls, rate]);

  const goTo = (i: number, keepPlaying = playing) => {
    const next = Math.max(0, Math.min(parts.length - 1, i));
    resume.current = keepPlaying;
    setIndex(next);
    write(key, String(next));
  };

  if (error)
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  if (!urls) return <Loader2 aria-label="Preparando el audio" className="w-5 h-5 animate-spin motion-reduce:animate-none text-fg-muted" />;

  const part = parts[Math.min(index, parts.length - 1)];
  const minutes = Math.max(1, Math.round(parts.reduce((s, p) => s + Number(p.seconds), 0) / 60 / rate));
  const control = 'inline-flex items-center justify-center rounded-full border border-line bg-surface-2 text-fg disabled:opacity-40';

  return (
    <div className="space-y-3">
      <audio
        ref={audio}
        src={urls[index]}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={() => audio.current && (audio.current.playbackRate = rate)}
        onEnded={() => {
          if (index + 1 < parts.length) goTo(index + 1, true);
          else {
            setPlaying(false);
            goTo(0, false);
          }
        }}
        onError={() => setError('No pudimos reproducir el audio. Recarga la página.')}
      />
      <div className="rounded-xl border border-primary/30 bg-primary/10 p-4 space-y-3">
        <div className="flex items-center justify-center gap-3">
          <button type="button" aria-label="Parte anterior" onClick={() => goTo(index - 1)} disabled={index === 0} className={`${control} w-12 h-12`}>
            <SkipBack aria-hidden="true" className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label={playing ? 'Pausar' : 'Escuchar'}
            onClick={() => (playing ? audio.current?.pause() : audio.current?.play().catch(() => setError('Tu navegador bloqueó el audio. Toca otra vez.')))}
            className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary text-on-primary hover:brightness-110"
          >
            {playing ? <Pause aria-hidden="true" className="w-7 h-7" /> : <Play aria-hidden="true" className="w-7 h-7" />}
          </button>
          <button type="button" aria-label="Parte siguiente" onClick={() => goTo(index + 1)} disabled={index >= parts.length - 1} className={`${control} w-12 h-12`}>
            <SkipForward aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs text-fg-muted text-center">
          Parte {index + 1} de {parts.length} · aprox. {minutes} min en total · voz generada con IA
        </p>
        <div role="group" aria-label="Velocidad" className="flex flex-wrap justify-center gap-2">
          {RATES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={rate === r}
              onClick={() => {
                setRate(r);
                write('studia_audio_rate', String(r));
              }}
              className={`min-h-[44px] min-w-[56px] px-3 rounded-lg border text-sm font-semibold ${rate === r ? 'bg-primary text-on-primary border-primary' : 'bg-surface-2 border-line text-fg'}`}
            >
              {r}x
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-fg mb-1">{part.title}</h3>
        <div className="max-h-[35vh] overflow-y-auto rounded-lg bg-surface-2 p-3 leading-relaxed text-fg">
          <MathText content={part.content} />
        </div>
      </div>
    </div>
  );
}
