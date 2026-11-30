'use client';

// Audiolibro del material con la voz del propio navegador: sin archivos que guardar ni servicios de pago. Lee frase por frase, marca la que suena y recuerda donde ibas.
// La pausa corta la voz y reanuda desde la misma frase (la pausa nativa falla en varios celulares).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { MathText } from '@/components/MathText';
import { forVoice, listeningMinutes, toSections } from '@/lib/audiobook/speech';
import { rankSpanishVoices, voiceQuality } from '@/lib/audiobook/voices';

const RATES = [0.75, 1, 1.25, 1.5];
const PREFS = 'studia_audio';
const SECTION_PAUSE_MS = 600;

// El almacenamiento del navegador puede no estar disponible (ventana privada): nunca rompe el reproductor.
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

export function AudioBook({ materialId, chunks }: { materialId: string; chunks: readonly { content: string }[] }) {
  const sections = useMemo(() => toSections(chunks), [chunks]);
  const flat = useMemo(() => sections.flatMap((section, s) => section.sentences.map((sentence) => ({ ...sentence, section: s }))), [sections]);

  const [supported, setSupported] = useState<boolean | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceId, setVoiceId] = useState('');
  const [rate, setRate] = useState(1);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');

  // Cada vez que se corta o se reinicia cambia el turno: los avisos de una voz vieja se ignoran.
  const turn = useRef(0);
  // Se guarda la frase en curso: algunos navegadores la descartan antes de avisar que termino.
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const settings = useRef({ rate: 1, voice: null as SpeechSynthesisVoice | null });
  const currentRef = useRef<HTMLButtonElement | null>(null);

  // De la que mejor suena a la que peor: sin elegir nada se usa la mejor que tenga el navegador.
  const spanish = useMemo(() => rankSpanishVoices(voices), [voices]);
  const voice = spanish.find((v) => v.voiceURI === voiceId) ?? spanish[0] ?? null;
  settings.current = { rate, voice };

  const stop = useCallback(() => {
    turn.current++;
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    setPlaying(false);
  }, []);

  useEffect(() => {
    const ok = typeof window !== 'undefined' && 'speechSynthesis' in window;
    setSupported(ok);
    if (!ok) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener?.('voiceschanged', load);
    setRate(RATES.includes(Number(read(`${PREFS}_rate`))) ? Number(read(`${PREFS}_rate`)) : 1);
    setVoiceId(read(`${PREFS}_voice`) ?? '');
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', load);
      turn.current++;
      window.speechSynthesis.cancel();
    };
  }, []);

  // Al cambiar de material se vuelve a donde se habia quedado.
  useEffect(() => {
    stop();
    const saved = Number(read(`${PREFS}_pos_${materialId}`));
    setIndex(Number.isInteger(saved) && saved > 0 && saved < flat.length ? saved : 0);
  }, [materialId, flat.length, stop]);

  const speakFrom = useCallback(
    (start: number) => {
      const synth = window.speechSynthesis;
      const mine = ++turn.current;
      synth.cancel();
      setError('');
      const say = (i: number) => {
        if (mine !== turn.current) return;
        if (i >= flat.length) {
          setPlaying(false);
          setIndex(0);
          write(`${PREFS}_pos_${materialId}`, '0');
          return;
        }
        setIndex(i);
        write(`${PREFS}_pos_${materialId}`, String(i));
        const u = new SpeechSynthesisUtterance(forVoice(flat[i].spoken));
        u.voice = settings.current.voice;
        u.lang = settings.current.voice?.lang ?? 'es-ES';
        u.rate = settings.current.rate;
        // Al cambiar de seccion se respira, como al leer en voz alta.
        u.onend = () => {
          if (i + 1 < flat.length && flat[i + 1].section !== flat[i].section) setTimeout(() => say(i + 1), SECTION_PAUSE_MS);
          else say(i + 1);
        };
        u.onerror = (e) => {
          if (mine !== turn.current || e.error === 'interrupted' || e.error === 'canceled') return;
          setPlaying(false);
          setError('Tu navegador no pudo leer en voz alta. Prueba con otra voz o con Chrome o Edge.');
        };
        utterance.current = u;
        synth.speak(u);
      };
      setPlaying(true);
      say(start);
    },
    [flat, materialId],
  );

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(flat.length - 1, i));
    if (playing) speakFrom(next);
    else {
      setIndex(next);
      write(`${PREFS}_pos_${materialId}`, String(next));
    }
  };

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  if (flat.length === 0) return <p className="text-sm text-fg-muted">Este material no tiene texto para escuchar.</p>;
  if (supported === false) return <p className="text-sm text-fg-muted">Tu navegador no permite leer en voz alta. Prueba con Chrome, Edge o Safari actualizados.</p>;
  if (supported === null) return <Loader2 aria-label="Preparando el audio" className="w-5 h-5 animate-spin motion-reduce:animate-none text-fg-muted" />;

  const current = flat[Math.min(index, flat.length - 1)];
  const section = sections[current.section];
  const firstOfSection = (s: number) => flat.findIndex((x) => x.section === s);
  const control = 'inline-flex items-center justify-center rounded-full border border-line bg-surface-2 text-fg transition motion-reduce:transition-none hover:border-line-strong disabled:opacity-40';

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-primary/30 bg-primary/10 p-4 space-y-3">
        <div className="flex items-center justify-center gap-3">
          <button type="button" aria-label="Frase anterior" onClick={() => goTo(index - 1)} disabled={index === 0} className={`${control} w-12 h-12`}>
            <SkipBack aria-hidden="true" className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label={playing ? 'Pausar' : 'Escuchar'}
            onClick={() => (playing ? stop() : speakFrom(index))}
            className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary text-on-primary transition motion-reduce:transition-none hover:brightness-110"
          >
            {playing ? <Pause aria-hidden="true" className="w-7 h-7" /> : <Play aria-hidden="true" className="w-7 h-7" />}
          </button>
          <button type="button" aria-label="Frase siguiente" onClick={() => goTo(index + 1)} disabled={index >= flat.length - 1} className={`${control} w-12 h-12`}>
            <SkipForward aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>

        <div className="h-2 rounded-full bg-surface-2 overflow-hidden" role="progressbar" aria-label="Avance de la lectura" aria-valuemin={0} aria-valuemax={flat.length} aria-valuenow={index + 1}>
          <div className="h-full bg-primary" style={{ width: `${((index + 1) / flat.length) * 100}%` }} />
        </div>
        <p className="text-xs text-fg-muted text-center">
          Frase {index + 1} de {flat.length} · aprox. {listeningMinutes(sections, rate)} min en total
          <span role="status" className="sr-only">
            {playing ? 'Reproduciendo' : 'En pausa'}
          </span>
        </p>

        <div role="group" aria-label="Velocidad" className="flex flex-wrap justify-center gap-2">
          {RATES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={rate === r}
              onClick={() => {
                setRate(r);
                settings.current.rate = r;
                write(`${PREFS}_rate`, String(r));
                if (playing) speakFrom(index);
              }}
              className={`min-h-[44px] min-w-[56px] px-3 rounded-lg border text-sm font-semibold ${rate === r ? 'bg-primary text-on-primary border-primary' : 'bg-surface-2 border-line text-fg'}`}
            >
              {r}x
            </button>
          ))}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-fg-muted">
            Sección
            <select value={current.section} onChange={(e) => goTo(firstOfSection(Number(e.target.value)))} className="mt-1 block w-full min-h-[44px] rounded-lg bg-surface-2 border border-line text-base text-fg px-2">
              {sections.map((s, i) => (
                <option key={i} value={i}>
                  {i + 1}. {s.title}
                </option>
              ))}
            </select>
          </label>
          {spanish.length > 1 && (
            <label className="text-xs text-fg-muted">
              Voz
              <select
                value={voice?.voiceURI ?? ''}
                onChange={(e) => {
                  setVoiceId(e.target.value);
                  settings.current.voice = spanish.find((v) => v.voiceURI === e.target.value) ?? null;
                  write(`${PREFS}_voice`, e.target.value);
                  if (playing) speakFrom(index);
                }}
                className="mt-1 block w-full min-h-[44px] rounded-lg bg-surface-2 border border-line text-base text-fg px-2"
              >
                {spanish.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {voiceQuality(v) === 'natural' ? '★ ' : ''}
                    {v.name}
                    {v.localService ? '' : ' (usa internet)'}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {voices.length > 0 && spanish.length === 0 && <p className="text-sm text-fg">Este dispositivo no tiene una voz en español instalada: puede sonar con acento extraño. Puedes añadirla en los ajustes de voz de tu equipo.</p>}
        {voice && voiceQuality(voice) === 'basica' && (
          <p className="text-xs text-fg-muted">¿La voz suena robótica? Abre Stud.ia en Microsoft Edge: trae voces en español más naturales (marcadas con ★) y gratuitas.</p>
        )}
        {voice && !voice.localService && <p className="text-xs text-fg-muted">Esta voz la genera un servicio del navegador por internet: el texto del material se le envía para leerlo.</p>}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>

      <div>
        <h3 className="text-sm font-semibold text-fg mb-2">{section.title}</h3>
        <ul className="max-h-[40vh] overflow-y-auto space-y-1 pr-1">
          {flat.map((s, i) =>
            s.section === current.section ? (
              <li key={i}>
                <button
                  type="button"
                  ref={i === index ? currentRef : undefined}
                  aria-current={i === index ? 'true' : undefined}
                  onClick={() => speakFrom(i)}
                  className={`w-full min-h-[44px] text-left rounded-lg px-3 py-2 leading-relaxed text-fg border-l-4 ${i === index ? 'bg-primary/15 border-primary font-medium' : 'border-transparent hover:bg-surface-2'}`}
                >
                  <MathText content={s.text} />
                </button>
              </li>
            ) : null,
          )}
        </ul>
        <p className="text-xs text-fg-muted mt-2">Toca una frase para escuchar desde ahí. Las fórmulas se leen en palabras.</p>
      </div>
    </div>
  );
}
