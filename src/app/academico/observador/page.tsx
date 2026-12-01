'use client';

// Observador de convivencia: reportar un caso, verlo, hacerle seguimiento e imprimirlo.
import { useCallback, useEffect, useState } from 'react';
import {
  anotarSeguimiento,
  cargarCaso,
  cargarObservador,
  faltantes,
  NIVEL_CASO,
  NOMBRE_ESTADO,
  reportar,
  type DelCatalogo,
  type DetalleCaso,
  type EstadoCaso,
  type PanelObservador,
  type Reporte,
} from '@/lib/academico/observador';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const BOTON = 'min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2';
const PRINCIPAL = 'min-h-[44px] rounded-xl bg-primary px-5 text-sm font-bold text-on-primary disabled:opacity-60';
const TONO_NIVEL: Record<number, string> = { 1: 'bg-n2/15 text-n2', 2: 'bg-cat6/15 text-cat6', 3: 'bg-n1/15 text-n1' };
const cuando = (iso: string) => new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
const ahoraLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function ObservadorPage() {
  const { institucion } = useColegio();
  const [panel, setPanel] = useState<PanelObservador | null>(null);
  const [fallo, setFallo] = useState('');
  const [nuevo, setNuevo] = useState(false);
  const [buscar, setBuscar] = useState('');
  const [nivel, setNivel] = useState(0);
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    try {
      setPanel(await cargarObservador(institucion.id));
      setFallo('');
    } catch (e) {
      setFallo((e as { code?: string }).code === '42501' ? 'Tu rol no tiene acceso al observador.' : 'No se pudo cargar el observador. Revisa tu conexión.');
    }
  }, [institucion.id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (fallo && !panel) return <p role="alert" className="rounded-xl border border-line bg-surface p-4">{fallo}</p>;
  if (!panel) return <p role="status" className="text-fg-muted">Cargando…</p>;

  const q = buscar.trim().toLowerCase();
  const visibles = panel.observaciones.filter((o) => (!nivel || o.nivel === nivel) && (!q || (o.estudiantes ?? []).some((e) => e.toLowerCase().includes(q))));

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <h1 className="mr-auto text-2xl font-bold">Observador</h1>
        <button type="button" className={PRINCIPAL} aria-expanded={nuevo} onClick={() => { setNuevo((v) => !v); setAviso(''); }}>
          {nuevo ? 'Cerrar el formulario' : 'Nuevo reporte'}
        </button>
      </div>
      <p role="status" className="text-sm text-n4 print:hidden">{aviso}</p>

      {nuevo && (
        <Formulario
          panel={panel}
          onGuardar={async (r) => {
            await reportar(institucion.id, r);
            setNuevo(false);
            setAviso('Reporte guardado.');
            await cargar();
          }}
        />
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_12rem] print:hidden">
        <label className="text-sm text-fg-muted">
          Buscar por estudiante
          <input className={CAMPO} value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        </label>
        <label className="text-sm text-fg-muted">
          Nivel
          <select className={CAMPO} value={nivel} onChange={(e) => setNivel(Number(e.target.value))}>
            <option value={0}>Todos</option>
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {NIVEL_CASO[n]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {visibles.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface p-6 text-center print:hidden">{panel.observaciones.length === 0 ? 'Todavía no hay reportes.' : 'Ningún reporte coincide.'}</p>
      ) : (
        <ul className="space-y-2">
          {visibles.map((o) => (
            <Caso key={`${o.id}.${o.estado}`} o={o} gestiona={panel.puede_gestionar} colegio={institucion.nombre} recargar={cargar} />
          ))}
        </ul>
      )}
    </>
  );
}

function Caso({ o, gestiona, colegio, recargar }: { o: PanelObservador['observaciones'][number]; gestiona: boolean; colegio: string; recargar: () => Promise<void> }) {
  const [detalle, setDetalle] = useState<DetalleCaso | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState<EstadoCaso>(o.estado);
  const [mensaje, setMensaje] = useState('');

  const abrir = async () => {
    setAbierto((v) => !v);
    if (detalle) return;
    try {
      setDetalle(await cargarCaso(o.id));
    } catch {
      setMensaje('No se pudo abrir el caso.');
    }
  };

  return (
    <li className={`rounded-2xl border border-line bg-surface p-3 ${abierto ? '' : 'print:hidden'}`}>
      {abierto && <p className="hidden text-lg font-bold print:block">{colegio} · Observador del estudiante</p>}
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-lg px-2 py-1 text-sm font-bold ${TONO_NIVEL[o.nivel]}`}>{NIVEL_CASO[o.nivel]}</span>
        <p className="mr-auto min-w-[10rem]">
          <span className="font-semibold">{(o.estudiantes ?? []).join(', ')}</span>
          <span className="block text-xs text-fg-muted">
            {cuando(o.ocurrida_en)} · {(o.faltas ?? []).join('; ')}
          </span>
        </p>
        {o.privada && <span className="rounded-lg bg-cat5/15 px-2 py-1 text-xs text-cat5">Privado</span>}
        <span className="text-sm text-fg-muted">{NOMBRE_ESTADO[o.estado]}</span>
        <button type="button" className={`${BOTON} print:hidden`} aria-expanded={abierto} onClick={() => void abrir()}>
          {abierto ? 'Ocultar' : 'Abrir'}
        </button>
      </div>

      {abierto && detalle && (
        <div className="mt-3 space-y-3 border-t border-line pt-3 text-sm">
          <p className="whitespace-pre-wrap">{detalle.relato}</p>
          {detalle.consecuencias.length > 0 && <p><strong>Consecuencias y compromisos:</strong> {detalle.consecuencias.join('; ')}</p>}
          <p className="text-fg-muted">Reportó: {detalle.reportada_por ?? 'sin nombre'}</p>
          {detalle.seguimientos.length > 0 && (
            <ol className="space-y-2 border-l-2 border-cat1 pl-3">
              {detalle.seguimientos.map((s, i) => (
                <li key={i}>
                  <span className="block text-xs text-fg-muted">
                    {cuando(s.en)} · {s.quien ?? 'sin nombre'} · {NOMBRE_ESTADO[s.estado]}
                  </span>
                  {s.texto}
                </li>
              ))}
            </ol>
          )}
          <div className="hidden gap-8 pt-16 print:flex">
            <p className="flex-1 border-t pt-1">Coordinación</p>
            <p className="flex-1 border-t pt-1">Estudiante</p>
            <p className="flex-1 border-t pt-1">Acudiente</p>
          </div>
          {o.estado !== 'anulada' && (
            <form
              className="flex flex-wrap items-end gap-2 print:hidden"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!texto.trim()) return setMensaje('Escribe el seguimiento.');
                setMensaje('');
                try {
                  await anotarSeguimiento(o.id, texto, estado === o.estado ? null : estado);
                  setTexto('');
                  setDetalle(await cargarCaso(o.id));
                  await recargar();
                } catch {
                  setMensaje('No se pudo guardar. Revisa tu conexión.');
                }
              }}
            >
              <label className="min-w-[14rem] flex-1 text-fg-muted">
                Seguimiento
                <textarea className={`${CAMPO} py-2`} rows={2} maxLength={2000} value={texto} onChange={(e) => { setTexto(e.target.value); setMensaje(''); }} />
              </label>
              {gestiona && (
                <label className="text-fg-muted">
                  Estado
                  <select className={CAMPO} value={estado} onChange={(e) => setEstado(e.target.value as EstadoCaso)}>
                    {(Object.keys(NOMBRE_ESTADO) as EstadoCaso[]).map((k) => (
                      <option key={k} value={k}>
                        {NOMBRE_ESTADO[k]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button type="submit" className={PRINCIPAL}>
                Anotar
              </button>
              <button type="button" className={BOTON} onClick={() => window.print()}>
                Imprimir
              </button>
            </form>
          )}
        </div>
      )}
      {mensaje && <p role="alert" className="mt-2 text-sm text-danger">{mensaje}</p>}
    </li>
  );
}

function Elegidos({ opciones, elegidos, onCambiar }: { opciones: DelCatalogo[]; elegidos: string[]; onCambiar: (ids: string[]) => void }) {
  return (
    <div className="space-y-1">
      {opciones.map((o) => (
        <label key={o.id} className="flex min-h-[44px] items-center gap-3 rounded-xl px-2 hover:bg-surface-2">
          <input type="checkbox" className="h-5 w-5" checked={elegidos.includes(o.id)} onChange={(e) => onCambiar(e.target.checked ? [...elegidos, o.id] : elegidos.filter((x) => x !== o.id))} />
          <span className="text-sm">{o.descripcion}</span>
        </label>
      ))}
    </div>
  );
}

function Formulario({ panel, onGuardar }: { panel: PanelObservador; onGuardar: (r: Reporte) => Promise<void> }) {
  const [r, setR] = useState<Reporte>(() => ({ nivel: 0, ocurrida_en: ahoraLocal(), tipos: [], consecuencias: [], estudiantes: [], relato: '', privada: false }));
  const [grupo, setGrupo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const poner = (cambio: Partial<Reporte>) => { setR((v) => ({ ...v, ...cambio })); setMensaje(''); };
  const falta = faltantes(r);
  const grupos = Array.from(new Set(panel.estudiantes.map((e) => nombreGrupo(e.grado, e.letra))));
  const delGrupo = panel.estudiantes.filter((e) => nombreGrupo(e.grado, e.letra) === (grupo || grupos[0]));

  return (
    <form
      className="space-y-4 rounded-2xl border border-cat1 bg-surface p-4 print:hidden"
      onSubmit={async (e) => {
        e.preventDefault();
        if (falta.length > 0) return;
        setOcupado(true);
        try {
          await onGuardar(r);
        } catch {
          setMensaje('No se pudo guardar el reporte. Revisa tu conexión e intenta de nuevo.');
          setOcupado(false);
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-fg-muted">
          Fecha y hora de los hechos
          <input type="datetime-local" className={CAMPO} value={r.ocurrida_en} max={ahoraLocal()} onChange={(e) => poner({ ocurrida_en: e.target.value })} />
        </label>
        <label className="text-sm text-fg-muted">
          Nivel del caso
          <select className={CAMPO} value={r.nivel} onChange={(e) => poner({ nivel: Number(e.target.value), tipos: [], consecuencias: [] })}>
            <option value={0}>Elige el nivel</option>
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {NIVEL_CASO[n]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {r.nivel > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset>
            <legend className="font-semibold">Tipo de falta</legend>
            <Elegidos opciones={panel.tipos.filter((t) => t.nivel === r.nivel)} elegidos={r.tipos} onCambiar={(tipos) => poner({ tipos })} />
          </fieldset>
          <fieldset>
            <legend className="font-semibold">Consecuencias y compromisos (opcional)</legend>
            <Elegidos opciones={panel.consecuencias.filter((c) => c.nivel === r.nivel)} elegidos={r.consecuencias} onCambiar={(consecuencias) => poner({ consecuencias })} />
          </fieldset>
        </div>
      )}

      <fieldset className="space-y-2">
        <legend className="font-semibold">Estudiantes implicados ({r.estudiantes.length})</legend>
        <div className="flex flex-wrap gap-2">
          {r.estudiantes.map((id) => (
            <button key={id} type="button" className="min-h-[44px] rounded-xl bg-cat1/15 px-3 text-sm text-cat1" onClick={() => poner({ estudiantes: r.estudiantes.filter((x) => x !== id) })}>
              {panel.estudiantes.find((e) => e.id === id)?.nombre} <span aria-label="quitar">✕</span>
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-fg-muted">
            Curso
            <select className={CAMPO} value={grupo || grupos[0] || ''} onChange={(e) => setGrupo(e.target.value)}>
              {grupos.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className="text-sm text-fg-muted">
            Agregar estudiante
            <select className={CAMPO} value="" onChange={(e) => e.target.value && !r.estudiantes.includes(e.target.value) && poner({ estudiantes: [...r.estudiantes, e.target.value] })}>
              <option value="">Elige…</option>
              {delGrupo.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      <label className="block text-sm text-fg-muted">
        Relato de los hechos (lugar, contexto y lo que dijeron los implicados)
        <textarea className={`${CAMPO} py-2`} rows={5} maxLength={4000} value={r.relato} onChange={(e) => poner({ relato: e.target.value })} />
      </label>
      <label className="flex min-h-[44px] items-center gap-3 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={r.privada} onChange={(e) => poner({ privada: e.target.checked })} />
        Privado: solo lo ven coordinación, rectoría y quien lo reporta
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-sm text-n2">{falta.length > 0 ? `Falta: ${falta.join(', ')}.` : ''}</p>
        <button type="submit" className={PRINCIPAL} disabled={ocupado || falta.length > 0}>
          {ocupado ? 'Guardando…' : 'Guardar reporte'}
        </button>
      </div>
      {mensaje && <p role="alert" className="text-sm text-danger">{mensaje}</p>}
    </form>
  );
}
