'use client';

// Coordinacion: a quien citar, justificar novedades, hacer la citacion, imprimirla y anotar como termino.
import { useCallback, useEffect, useState } from 'react';
import {
  actualizarCitacion,
  cargarCitaciones,
  cargarNovedades,
  citar,
  ESTADOS,
  fechaCorta,
  justificar,
  JUSTIFICACIONES,
  motivoSugerido,
  NOMBRE_CITACION,
  type Citacion,
  type EstadoCitacion,
  type Justificacion,
  type Novedad,
  type PanelCitaciones,
  type ParaCitar,
} from '@/lib/academico/asistencia';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const BOTON = 'min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2';
const PRINCIPAL = 'min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-60';
const TONO: Record<EstadoCitacion, string> = { pendiente: 'bg-n2/15 text-n2', atendida: 'bg-n4/15 text-n4', no_asistio: 'bg-n1/15 text-n1', anulada: 'bg-surface-2 text-fg-muted' };
const cuando = (iso: string) => new Date(iso).toLocaleString('es-CO', { dateStyle: 'long', timeStyle: 'short' });
/** De la fecha guardada al formato del campo datetime-local, en la hora del equipo. */
const paraCampo = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const desdeCampo = (v: string) => (v ? new Date(v).toISOString() : null);

export default function CitacionesPage() {
  const { institucion } = useColegio();
  const [panel, setPanel] = useState<PanelCitaciones | null>(null);
  const [fallo, setFallo] = useState('');
  const [pestana, setPestana] = useState<'citar' | 'hechas'>('citar');
  const [imprimir, setImprimir] = useState<Citacion | null>(null);

  const cargar = useCallback(async () => {
    try {
      setPanel(await cargarCitaciones(institucion.id));
      setFallo('');
    } catch (e) {
      setFallo((e as { code?: string }).code === '42501' ? 'Las citaciones las ven rectoría, coordinación y secretaría.' : 'No se pudieron cargar las citaciones. Revisa tu conexión.');
    }
  }, [institucion.id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (imprimir) window.print();
  }, [imprimir]);

  if (fallo && !panel) return <p role="alert" className="rounded-xl border border-line bg-surface p-4">{fallo}</p>;
  if (!panel) return <p role="status" className="text-fg-muted">Cargando…</p>;

  const pestanas = [
    { id: 'citar' as const, nombre: `Para citar (${panel.para_citar.length})` },
    { id: 'hechas' as const, nombre: `Citaciones (${panel.citaciones.length})` },
  ];

  return (
    <>
      <div className="space-y-4 print:hidden">
        <h1 className="text-2xl font-bold">Citaciones</h1>
        <p className="text-sm text-fg-muted">Aparece para citar quien junta {panel.umbral} o más novedades sin justificar que no estén ya en una citación.</p>
        <div role="group" aria-label="Qué ver" className="flex gap-2">
          {pestanas.map((p) => (
            <button key={p.id} type="button" aria-pressed={pestana === p.id} onClick={() => setPestana(p.id)} className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold ${pestana === p.id ? 'border-cat3 bg-cat3/15 text-cat3' : 'border-line text-fg-muted'}`}>
              {p.nombre}
            </button>
          ))}
        </div>
        {fallo && <p role="alert" className="text-sm text-danger">{fallo}</p>}

        {pestana === 'citar' &&
          (panel.para_citar.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface p-6 text-center">Nadie llega hoy a {panel.umbral} novedades sin justificar.</p>
          ) : (
            <ul className="space-y-2">
              {panel.para_citar.map((p) => (
                <Pendiente key={p.estudiante} p={p} editable={panel.puede_editar} recargar={cargar} />
              ))}
            </ul>
          ))}

        {pestana === 'hechas' &&
          (panel.citaciones.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface p-6 text-center">Todavía no se ha hecho ninguna citación.</p>
          ) : (
            <ul className="space-y-2">
              {panel.citaciones.map((c) => (
                <Hecha key={`${c.id}.${c.estado}.${c.fecha_cita}.${c.observaciones}`} c={c} editable={panel.puede_editar} recargar={cargar} onImprimir={() => setImprimir({ ...c })} />
              ))}
            </ul>
          ))}
      </div>

      {imprimir && (
        <article className="hidden space-y-6 bg-white p-8 text-black print:block">
          <header className="border-b border-black pb-3">
            <p className="text-xl font-bold">{institucion.nombre}</p>
            <p className="text-sm">Citación a acudiente · {new Date(imprimir.creada_en).toLocaleDateString('es-CO', { dateStyle: 'long' })}</p>
          </header>
          <p>Señor(a) acudiente de <strong>{imprimir.nombre}</strong>:</p>
          <p>Le solicitamos presentarse en la coordinación {imprimir.fecha_cita ? <>el <strong>{cuando(imprimir.fecha_cita)}</strong></> : 'en la fecha que se le informe'}.</p>
          <p>Motivo: {imprimir.motivo}</p>
          <div className="flex justify-between gap-8 pt-16 text-sm">
            <p className="flex-1 border-t border-black pt-1">Coordinación</p>
            <p className="flex-1 border-t border-black pt-1">Firma del acudiente</p>
          </div>
        </article>
      )}
    </>
  );
}

function Pendiente({ p, editable, recargar }: { p: ParaCitar; editable: boolean; recargar: () => Promise<void> }) {
  const [abierto, setAbierto] = useState<'' | 'novedades' | 'citar'>('');
  const [novedades, setNovedades] = useState<Novedad[] | null>(null);
  const [motivo, setMotivo] = useState(() => motivoSugerido(p));
  const [fecha, setFecha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState('');

  const verNovedades = async () => {
    setAbierto(abierto === 'novedades' ? '' : 'novedades');
    try {
      setNovedades(await cargarNovedades(p.estudiante));
    } catch {
      setMensaje('No se pudieron cargar las novedades.');
    }
  };

  const hacer = async (accion: () => Promise<unknown>) => {
    setOcupado(true);
    setMensaje('');
    try {
      await accion();
      await recargar();
    } catch {
      setMensaje('No se pudo guardar. Revisa tu conexión.');
    }
    setOcupado(false);
  };

  return (
    <li className="rounded-2xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto">
          <span className="font-semibold">{p.nombre}</span>
          {p.grado !== null && <span className="ml-2 text-sm text-fg-muted">{nombreGrupo(p.grado, p.letra ?? '')}</span>}
          <span className="block text-xs text-fg-muted">
            Faltas: {p.faltas} · Retardos: {p.retardos} · Evasiones: {p.evasiones} · última el {fechaCorta(p.ultima)}
          </span>
        </p>
        <span className="rounded-lg bg-n1/15 px-3 py-1 text-lg font-bold text-n1">{p.novedades}</span>
        <button type="button" className={BOTON} aria-expanded={abierto === 'novedades'} onClick={() => void verNovedades()}>
          Ver y justificar
        </button>
        {editable && (
          <button type="button" className={PRINCIPAL} aria-expanded={abierto === 'citar'} onClick={() => setAbierto(abierto === 'citar' ? '' : 'citar')}>
            Citar
          </button>
        )}
      </div>

      {abierto === 'novedades' && (
        <ul className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
          {!novedades && <li className="text-fg-muted">Cargando…</li>}
          {novedades?.map((n) => (
            <li key={n.sesion} className="flex flex-wrap items-center gap-2">
              <span className="mr-auto">
                {fechaCorta(n.fecha)} · {n.hora}.ª hora · {n.asignatura} · <strong>{ESTADOS.find((e) => e.id === n.estado)?.nombre}</strong>
                {n.citada && <span className="text-fg-muted"> · ya citada</span>}
              </span>
              <select
                aria-label={`Justificación del ${fechaCorta(n.fecha)}`}
                className={CAMPO}
                disabled={ocupado}
                value={n.justificacion ?? ''}
                onChange={(e) =>
                  void hacer(async () => {
                    await justificar(n.sesion, p.estudiante, (e.target.value || null) as Justificacion | null, '');
                    setNovedades(await cargarNovedades(p.estudiante));
                  })
                }
              >
                <option value="">Sin justificar</option>
                {JUSTIFICACIONES.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.nombre}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}

      {abierto === 'citar' && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!motivo.trim()) return setMensaje('Escribe el motivo de la citación.');
            void hacer(() => citar(p.estudiante, motivo, desdeCampo(fecha)));
          }}
        >
          <label className="min-w-[14rem] flex-1 text-sm text-fg-muted">
            <span className="block">Motivo</span>
            <textarea className={`${CAMPO} w-full py-2`} rows={2} maxLength={500} value={motivo} onChange={(e) => { setMotivo(e.target.value); setMensaje(''); }} />
          </label>
          <label className="text-sm text-fg-muted">
            <span className="block">Fecha de la cita (opcional)</span>
            <input type="datetime-local" className={CAMPO} value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </label>
          <button type="submit" className={PRINCIPAL} disabled={ocupado}>
            {ocupado ? 'Guardando…' : 'Crear citación'}
          </button>
        </form>
      )}
      {mensaje && <p role="alert" className="mt-2 text-sm text-danger">{mensaje}</p>}
    </li>
  );
}

function Hecha({ c, editable, recargar, onImprimir }: { c: Citacion; editable: boolean; recargar: () => Promise<void>; onImprimir: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const [estado, setEstado] = useState<EstadoCitacion>(c.estado);
  const [fecha, setFecha] = useState(paraCampo(c.fecha_cita));
  const [observaciones, setObservaciones] = useState(c.observaciones);
  const [mensaje, setMensaje] = useState('');

  return (
    <li className="rounded-2xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto">
          <span className="font-semibold">{c.nombre}</span>
          <span className="block text-xs text-fg-muted">
            {c.fecha_cita ? `Cita: ${cuando(c.fecha_cita)}` : 'Sin fecha de cita'} · {c.novedades} novedades
          </span>
        </p>
        <span className={`rounded-lg px-3 py-1 text-sm font-bold ${TONO[c.estado]}`}>{NOMBRE_CITACION[c.estado]}</span>
        {c.estado !== 'anulada' && (
          <button type="button" className={BOTON} onClick={onImprimir}>
            Imprimir
          </button>
        )}
        {editable && c.estado !== 'anulada' && (
          <button type="button" className={BOTON} aria-expanded={abierta} onClick={() => setAbierta((v) => !v)}>
            Actualizar
          </button>
        )}
      </div>
      <p className="mt-2 text-sm">{c.motivo}</p>
      {c.observaciones && !abierta && <p className="text-sm text-fg-muted">Observaciones: {c.observaciones}</p>}
      {abierta && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setMensaje('');
            try {
              await actualizarCitacion(c.id, estado, desdeCampo(fecha), observaciones);
              await recargar();
              setAbierta(false);
            } catch {
              setMensaje('No se pudo guardar. Revisa tu conexión.');
            }
          }}
        >
          <label className="text-sm text-fg-muted">
            <span className="block">Estado</span>
            <select className={CAMPO} value={estado} onChange={(e) => setEstado(e.target.value as EstadoCitacion)}>
              {(Object.keys(NOMBRE_CITACION) as EstadoCitacion[]).map((k) => (
                <option key={k} value={k}>
                  {NOMBRE_CITACION[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-fg-muted">
            <span className="block">Fecha de la cita</span>
            <input type="datetime-local" className={CAMPO} value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </label>
          <label className="min-w-[14rem] flex-1 text-sm text-fg-muted">
            <span className="block">Observaciones</span>
            <textarea className={`${CAMPO} w-full py-2`} rows={2} maxLength={1000} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
          </label>
          <button type="submit" className={PRINCIPAL}>
            Guardar
          </button>
          {estado === 'anulada' && <p className="w-full text-sm text-fg-muted">Al anularla, sus novedades vuelven a la lista para citar.</p>}
          {mensaje && <p role="alert" className="w-full text-sm text-danger">{mensaje}</p>}
        </form>
      )}
    </li>
  );
}
