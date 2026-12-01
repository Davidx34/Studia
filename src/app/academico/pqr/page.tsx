'use client';

// PQR: registrar, asignar, responder y cerrar, con el plazo a la vista.
import { useCallback, useEffect, useState } from 'react';
import {
  cargarPqr,
  crearPqr,
  detallePqr,
  gestionarPqr,
  mensajeComunicacion,
  NOMBRE_ESTADO_PQR,
  NOMBRE_TIPO,
  textoPlazo,
  type DetallePqr,
  type EstadoPqr,
  type ListaPqr,
  type TipoPqr,
} from '@/lib/academico/comunicacion';
import { hoyColombia } from '@/lib/academico/asistencia';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const TONO: Record<EstadoPqr, string> = { recibida: 'bg-n2/15 text-n2', en_tramite: 'bg-n3/15 text-n3', respondida: 'bg-n4/15 text-n4', cerrada: 'bg-surface-2 text-fg-muted' };

export default function PqrPage() {
  const { institucion } = useColegio();
  const [lista, setLista] = useState<ListaPqr | null>(null);
  const [aviso, setAviso] = useState('');
  const [nueva, setNueva] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setLista(await cargarPqr(institucion.id));
    } catch (e) {
      setAviso((e as { code?: string }).code === '42501' ? 'Las PQR las ven rectoría, coordinación, secretaría y quien las tenga asignadas.' : 'No se pudieron cargar. Revisa tu conexión.');
    }
  }, [institucion.id]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!lista) return <p role="status" className="rounded-xl border border-line bg-surface p-4">{aviso || 'Cargando…'}</p>;
  const hoy = hoyColombia();
  const vencidas = lista.pqr.filter((p) => p.vencida).length;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">PQR</h1>
        {lista.puede_crear && (
          <button type="button" aria-expanded={nueva} className="min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary" onClick={() => setNueva((v) => !v)}>
            {nueva ? 'Cerrar el formulario' : 'Registrar una PQR'}
          </button>
        )}
      </div>
      <p className="text-sm text-fg-muted">
        Plazo de respuesta del colegio: {lista.dias} días calendario desde que se registra.
        {vencidas > 0 && <strong className="ml-2 text-n1">{vencidas} vencidas</strong>}
      </p>
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>
      {nueva && (
        <Formulario
          lista={lista}
          onGuardar={async (d) => {
            await crearPqr(institucion.id, d);
            setNueva(false);
            setAviso('PQR registrada.');
            await cargar();
          }}
        />
      )}
      {lista.pqr.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface p-6 text-center">No hay PQR para mostrar.</p>
      ) : (
        <ul className="space-y-2">
          {lista.pqr.map((p) => (
            <Fila key={`${p.id}.${p.estado}.${p.asignada_a}`} p={p} hoy={hoy} lista={lista} recargar={cargar} />
          ))}
        </ul>
      )}
    </>
  );
}

function Fila({ p, hoy, lista, recargar }: { p: ListaPqr['pqr'][number]; hoy: string; lista: ListaPqr; recargar: () => Promise<void> }) {
  const [d, setD] = useState<DetallePqr | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState<EstadoPqr>(p.estado === 'recibida' ? 'en_tramite' : p.estado);
  const [asignar, setAsignar] = useState('');
  const [mensaje, setMensaje] = useState('');
  const plazo = textoPlazo(p, hoy);

  const abrir = async () => {
    setAbierto((v) => !v);
    if (d) return;
    try {
      setD(await detallePqr(p.id));
    } catch {
      setMensaje('No se pudo abrir.');
    }
  };

  return (
    <li className="rounded-2xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-lg bg-cat1/15 px-2 py-1 text-xs font-bold text-cat1">{NOMBRE_TIPO[p.tipo]}</span>
        <p className="mr-auto min-w-[10rem]">
          <span className="font-semibold">{p.asunto}</span>
          <span className="block text-xs text-fg-muted">
            {p.solicitante} · {new Date(p.creada_en).toLocaleDateString('es-CO', { dateStyle: 'medium' })}
            {p.asignada_a ? ` · a cargo de ${p.es_mia ? 'ti' : p.asignada_a}` : ' · sin asignar'}
          </span>
        </p>
        {plazo && <span className={`text-sm ${p.vencida ? 'font-bold text-n1' : 'text-fg-muted'}`}>{plazo}</span>}
        <span className={`rounded-lg px-2 py-1 text-xs font-bold ${TONO[p.estado]}`}>{NOMBRE_ESTADO_PQR[p.estado]}</span>
        <button type="button" aria-expanded={abierto} className="min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium" onClick={() => void abrir()}>
          {abierto ? 'Ocultar' : 'Abrir'}
        </button>
      </div>
      {abierto && d && (
        <div className="mt-3 space-y-3 border-t border-line pt-3 text-sm">
          <p className="whitespace-pre-wrap">{d.detalle}</p>
          <p className="text-fg-muted">
            Contacto: {d.contacto || 'sin registrar'}
            {d.estudiante ? ` · Estudiante: ${d.estudiante}` : ''}
          </p>
          {d.gestiones.length > 0 && (
            <ol className="space-y-2 border-l-2 border-cat1 pl-3">
              {d.gestiones.map((g, i) => (
                <li key={i}>
                  <span className="block text-xs text-fg-muted">
                    {new Date(g.en).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })} · {g.quien ?? 'sin nombre'} · {NOMBRE_ESTADO_PQR[g.estado]}
                  </span>
                  {g.texto}
                </li>
              ))}
            </ol>
          )}
          {p.estado !== 'cerrada' && (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!texto.trim()) return setMensaje('Escribe qué se hizo o respondió.');
                try {
                  await gestionarPqr(p.id, texto, estado, asignar || null);
                  await recargar();
                } catch (err) {
                  setMensaje(mensajeComunicacion(err));
                }
              }}
            >
              <label className="min-w-[14rem] flex-1 text-fg-muted">
                Gestión o respuesta
                <textarea className={`${CAMPO} py-2`} rows={2} maxLength={3000} value={texto} onChange={(e) => { setTexto(e.target.value); setMensaje(''); }} />
              </label>
              <label className="text-fg-muted">
                Estado
                <select className={CAMPO} value={estado} onChange={(e) => setEstado(e.target.value as EstadoPqr)}>
                  {(Object.keys(NOMBRE_ESTADO_PQR) as EstadoPqr[]).map((k) => (
                    <option key={k} value={k}>
                      {NOMBRE_ESTADO_PQR[k]}
                    </option>
                  ))}
                </select>
              </label>
              {lista.puede_asignar && (
                <label className="text-fg-muted">
                  Asignar a
                  <select className={CAMPO} value={asignar} onChange={(e) => setAsignar(e.target.value)}>
                    <option value="">Sin cambio</option>
                    {lista.responsables.map((r) => (
                      <option key={r.usuario} value={r.usuario}>
                        {r.nombre ?? 'Sin nombre'}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button type="submit" className="min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary">
                Guardar
              </button>
            </form>
          )}
        </div>
      )}
      {mensaje && <p role="alert" className="mt-2 text-sm text-danger">{mensaje}</p>}
    </li>
  );
}

function Formulario({ lista, onGuardar }: { lista: ListaPqr; onGuardar: (d: { tipo: TipoPqr; asunto: string; detalle: string; solicitante: string; contacto: string; estudiante: string }) => Promise<void> }) {
  const [f, setF] = useState({ tipo: 'peticion' as TipoPqr, asunto: '', detalle: '', solicitante: '', contacto: '', estudiante: '' });
  const [mensaje, setMensaje] = useState('');
  const [ocupado, setOcupado] = useState(false);
  return (
    <form
      className="space-y-3 rounded-2xl border border-cat1 bg-surface p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (f.asunto.trim().length < 5 || f.detalle.trim().length < 10 || f.solicitante.trim().length < 3) return setMensaje('Completa asunto (5 letras), detalle (10) y quién la presenta.');
        setOcupado(true);
        try {
          await onGuardar(f);
        } catch (err) {
          setMensaje(mensajeComunicacion(err));
          setOcupado(false);
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-fg-muted">
          Tipo
          <select className={CAMPO} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoPqr })}>
            {(Object.keys(NOMBRE_TIPO) as TipoPqr[]).map((t) => (
              <option key={t} value={t}>
                {NOMBRE_TIPO[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          Asunto
          <input className={CAMPO} maxLength={150} value={f.asunto} onChange={(e) => { setF({ ...f, asunto: e.target.value }); setMensaje(''); }} />
        </label>
        <label className="text-sm text-fg-muted">
          Quién la presenta
          <input className={CAMPO} maxLength={120} value={f.solicitante} onChange={(e) => setF({ ...f, solicitante: e.target.value })} />
        </label>
        <label className="text-sm text-fg-muted">
          Contacto (teléfono o correo)
          <input className={CAMPO} maxLength={120} value={f.contacto} onChange={(e) => setF({ ...f, contacto: e.target.value })} />
        </label>
      </div>
      <label className="block text-sm text-fg-muted">
        Estudiante relacionado (opcional)
        <select className={CAMPO} value={f.estudiante} onChange={(e) => setF({ ...f, estudiante: e.target.value })}>
          <option value="">Ninguno</option>
          {lista.estudiantes.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm text-fg-muted">
        Detalle
        <textarea className={`${CAMPO} py-2`} rows={4} maxLength={4000} value={f.detalle} onChange={(e) => { setF({ ...f, detalle: e.target.value }); setMensaje(''); }} />
      </label>
      <button type="submit" disabled={ocupado} className="min-h-[44px] rounded-xl bg-primary px-5 text-sm font-bold text-on-primary disabled:opacity-60">
        {ocupado ? 'Guardando…' : 'Registrar'}
      </button>
      {mensaje && <p role="alert" className="text-sm text-danger">{mensaje}</p>}
    </form>
  );
}
