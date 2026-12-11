'use client';

// Psicorientacion: remitir un estudiante y, orientacion, atender los casos. El contenido solo lo lee orientacion.
import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';

type Estado = 'pendiente' | 'en_atencion' | 'cerrada';
const NOMBRE: Record<Estado, string> = { pendiente: 'Pendiente', en_atencion: 'En atención', cerrada: 'Cerrada' };
const TONO: Record<Estado, string> = { pendiente: 'bg-n2/15 text-n2', en_atencion: 'bg-n3/15 text-n3', cerrada: 'bg-n4/15 text-n4' };
const AUTOMATICO = '[Aviso automático de Toñito]';
const CAMPO = 'w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-base text-fg';
const PRINCIPAL = 'min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-60';
const cuando = (iso: string) => new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });

interface Panel {
  es_orientador: boolean;
  estudiantes: { id: string; nombre: string; grado: number; letra: string }[];
  remisiones: { id: string; estudiante: string; estado: Estado; creada_en: string; motivo: string | null; remitida_por: string | null; sesiones: number }[];
}
type Sesion = { fecha: string; nota: string; quien: string | null };

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export default function OrientacionPage() {
  const { institucion } = useColegio();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [aviso, setAviso] = useState('');
  const [grupo, setGrupo] = useState('');
  const [estudiante, setEstudiante] = useState('');
  const [motivo, setMotivo] = useState('');

  const cargar = useCallback(async () => {
    try {
      setPanel(await llamar<Panel>('escolar_orientacion', { p_institucion: institucion.id }));
    } catch (e) {
      setAviso((e as { code?: string }).code === '42501' ? 'Tu rol no tiene acceso a orientación.' : 'No se pudo cargar. Revisa tu conexión.');
    }
  }, [institucion.id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!panel) return <p role="status" className="rounded-xl border border-line bg-surface p-4">{aviso || 'Cargando…'}</p>;
  const grupos = Array.from(new Set(panel.estudiantes.map((e) => nombreGrupo(e.grado, e.letra))));
  const delGrupo = panel.estudiantes.filter((e) => nombreGrupo(e.grado, e.letra) === (grupo || grupos[0]));

  return (
    <>
      <h1 className="text-2xl font-bold">Psicorientación</h1>
      <p className="rounded-xl border border-cat5 bg-surface p-3 text-sm">
        Información reservada. El motivo lo ven orientación y quien remite; las notas de las sesiones, solo orientación, y cada vez que se abre un caso queda registrado.
      </p>

      <form
        className="space-y-3 rounded-2xl border border-line bg-surface p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!estudiante || motivo.trim().length < 10) return setAviso('Elige el estudiante y explica el motivo (al menos 10 letras).');
          try {
            await llamar('escolar_remitir', { p_institucion: institucion.id, p_estudiante: estudiante, p_motivo: motivo });
            setEstudiante('');
            setMotivo('');
            setAviso('Remisión enviada.');
            await cargar();
          } catch {
            setAviso('No se pudo enviar. Revisa tu conexión.');
          }
        }}
      >
        <h2 className="font-bold">Remitir un estudiante</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-fg-muted">
            Curso
            <select className={`${CAMPO} min-h-[44px]`} value={grupo || grupos[0] || ''} onChange={(e) => { setGrupo(e.target.value); setEstudiante(''); }}>
              {grupos.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className="text-sm text-fg-muted">
            Estudiante
            <select className={`${CAMPO} min-h-[44px]`} value={estudiante} onChange={(e) => { setEstudiante(e.target.value); setAviso(''); }}>
              <option value="">Elige…</option>
              {delGrupo.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block text-sm text-fg-muted">
          Motivo
          <textarea className={CAMPO} rows={3} maxLength={2000} value={motivo} onChange={(e) => { setMotivo(e.target.value); setAviso(''); }} />
        </label>
        <button type="submit" className={PRINCIPAL}>
          Enviar remisión
        </button>
      </form>
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>

      {panel.remisiones.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface p-6 text-center">No hay remisiones para mostrar.</p>
      ) : (
        <ul className="space-y-2">
          {panel.remisiones.map((r) => (
            <Remision key={`${r.id}.${r.estado}.${r.sesiones}`} r={r} orientador={panel.es_orientador} recargar={cargar} />
          ))}
        </ul>
      )}
    </>
  );
}

function Remision({ r, orientador, recargar }: { r: Panel['remisiones'][number]; orientador: boolean; recargar: () => Promise<void> }) {
  const [sesiones, setSesiones] = useState<Sesion[] | null>(null);
  const [nota, setNota] = useState('');
  const [estado, setEstado] = useState<Estado>(r.estado === 'pendiente' ? 'en_atencion' : r.estado);
  const [mensaje, setMensaje] = useState('');

  return (
    <li className="rounded-2xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto">
          <span className="font-semibold">{r.estudiante}</span>
          <span className="block text-xs text-fg-muted">
            {cuando(r.creada_en)}
            {r.motivo?.startsWith(AUTOMATICO) ? ' · aviso automático de Toñito' : r.remitida_por ? ` · remitió ${r.remitida_por}` : ''} · {r.sesiones} sesiones
          </span>
        </p>
        <span className={`rounded-lg px-2 py-1 text-xs font-bold ${TONO[r.estado]}`}>{NOMBRE[r.estado]}</span>
        {orientador && !sesiones && (
          <button
            type="button"
            className="min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium"
            onClick={() => llamar<Sesion[]>('escolar_caso_orientacion', { p_remision: r.id }).then(setSesiones).catch(() => setMensaje('No se pudo abrir.'))}
          >
            Abrir caso
          </button>
        )}
      </div>
      {r.motivo && <p className="mt-2 whitespace-pre-wrap text-sm">{r.motivo}</p>}
      {sesiones && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          {sesiones.map((s, i) => (
            <p key={i} className="border-l-2 border-cat5 pl-3 text-sm">
              <span className="block text-xs text-fg-muted">
                {cuando(s.fecha)} · {s.quien ?? 'sin nombre'}
              </span>
              <span className="whitespace-pre-wrap">{s.nota}</span>
            </p>
          ))}
          <form
            className="space-y-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!nota.trim()) return setMensaje('Escribe la nota de la sesión.');
              try {
                await llamar('escolar_registrar_sesion', { p_remision: r.id, p_fecha: new Date().toISOString(), p_nota: nota, p_estado: estado });
                await recargar();
              } catch {
                setMensaje('No se pudo guardar. Revisa tu conexión.');
              }
            }}
          >
            <label className="block text-sm text-fg-muted">
              Nota de la sesión de hoy
              <textarea className={CAMPO} rows={3} maxLength={4000} value={nota} onChange={(e) => { setNota(e.target.value); setMensaje(''); }} />
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm text-fg-muted">
                Estado del caso
                <select className={`${CAMPO} min-h-[44px]`} value={estado} onChange={(e) => setEstado(e.target.value as Estado)}>
                  {(Object.keys(NOMBRE) as Estado[]).map((k) => (
                    <option key={k} value={k}>
                      {NOMBRE[k]}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className={PRINCIPAL}>
                Guardar sesión
              </button>
            </div>
          </form>
        </div>
      )}
      {mensaje && <p role="alert" className="mt-2 text-sm text-danger">{mensaje}</p>}
    </li>
  );
}
