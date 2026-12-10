'use client';

// Asistente del SOI: boton flotante en el SOI. La conversacion vive solo mientras la pantalla esta abierta.
import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';

interface Turno {
  rol: 'usuario' | 'asistente';
  texto: string;
}

const SUGERENCIAS = {
  docente: ['¿Qué hago primero hoy?', '¿Quiénes necesitan más apoyo?', '¿Qué curso va peor y por qué?', '¿Quiénes bajaron este periodo?'],
  direccion: ['¿Qué es lo más urgente?', '¿Qué cursos hay que revisar?', '¿Mejoramos frente al periodo anterior?', '¿Dónde se concentra la reprobación?'],
};

export function Asistente({ para = 'docente' }: { para?: keyof typeof SUGERENCIAS }) {
  const [abierto, setAbierto] = useState(false);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [texto, setTexto] = useState('');
  const [espera, setEspera] = useState(false);
  const [fallo, setFallo] = useState('');
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fin.current?.scrollIntoView?.({ block: 'end' });
  }, [turnos, espera, fallo]);

  async function enviar(pregunta: string) {
    const q = pregunta.trim();
    if (!q || espera) return;
    const nuevos: Turno[] = [...turnos, { rol: 'usuario', texto: q }];
    setTurnos(nuevos);
    setTexto('');
    setFallo('');
    setEspera(true);
    try {
      const r = await fetch('/api/soi/asistente', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turnos: nuevos.slice(-5) }) });
      const j = (await r.json().catch(() => ({}))) as { respuesta?: string; error?: string };
      if (!r.ok || !j.respuesta) throw new Error(j.error ?? 'El asistente no pudo responder.');
      setTurnos([...nuevos, { rol: 'asistente', texto: j.respuesta }]);
    } catch (e) {
      // Se quita la pregunta sin respuesta y se devuelve al campo para reintentar.
      setTurnos(turnos);
      setTexto(q);
      setFallo(e instanceof TypeError ? 'Revisa tu conexión.' : (e as Error).message);
    } finally {
      setEspera(false);
    }
  }

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className="fixed bottom-4 right-4 z-50 inline-flex min-h-[48px] items-center gap-2 rounded-full bg-primary px-5 font-semibold text-on-primary shadow-lg print:hidden">
        <MessageCircle aria-hidden="true" className="h-5 w-5" />
        Asistente
      </button>
    );
  }

  return (
    <section
      aria-label="Asistente"
      onKeyDown={(e) => e.key === 'Escape' && setAbierto(false)}
      className="fixed inset-x-2 bottom-2 z-50 flex max-h-[80dvh] flex-col rounded-2xl border border-line-strong bg-surface text-fg shadow-xl sm:inset-x-auto sm:right-4 sm:w-[26rem] print:hidden"
    >
      <header className="flex items-center gap-2 border-b border-line p-3">
        <h2 className="mr-auto font-semibold">Asistente</h2>
        <button type="button" onClick={() => setAbierto(false)} aria-label="Cerrar el asistente" className="inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-surface-2">
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </header>

      <div aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-sm">
        {turnos.length === 0 && (
          <>
            <p className="text-fg-muted">{para === 'docente' ? 'Pregunta sobre tus cursos del periodo actual.' : 'Pregunta sobre los resultados y cursos a tu cargo en el periodo actual.'}</p>
            <div className="flex flex-wrap gap-2">
              {SUGERENCIAS[para].map((s) => (
                <button key={s} type="button" onClick={() => void enviar(s)} className="min-h-[40px] rounded-xl border border-line px-3 text-left hover:bg-surface-2">
                  {s}
                </button>
              ))}
            </div>
          </>
        )}
        {turnos.map((t, i) => (
          <p key={i} className={`whitespace-pre-wrap rounded-xl p-3 ${t.rol === 'usuario' ? 'ml-8 bg-primary/10' : 'mr-4 bg-surface-2'}`}>
            <span className="sr-only">{t.rol === 'usuario' ? 'Tú: ' : 'Asistente: '}</span>
            {t.texto}
          </p>
        ))}
        {espera && <p role="status" className="text-fg-muted">Pensando…</p>}
        {fallo && <p role="alert" className="text-danger">{fallo}</p>}
        <div ref={fin} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void enviar(texto);
        }}
        className="space-y-2 border-t border-line p-3"
      >
        <div className="flex gap-2">
          <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500} aria-label="Tu pregunta" placeholder="Escribe tu pregunta" className="min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base" />
          <button type="submit" disabled={espera || !texto.trim()} aria-label="Enviar" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary disabled:opacity-50">
            <Send aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <p className="text-xs text-fg-muted">A la IA no se envían los nombres de estudiantes ni de docentes. Puede equivocarse: revisa antes de decidir.</p>
      </form>
    </section>
  );
}
