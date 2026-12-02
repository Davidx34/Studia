'use client';

// Portal de familias: lo que un acudiente puede ver de su acudido y las solicitudes (PQR) que puede presentar.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CambiarRol } from '@/components/ui/CambiarRol';
import { LogoutButton } from '@/components/LogoutButton';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { categoria, NIVELES } from '@/lib/academico/colores';
import { fechaCorta, hoyColombia } from '@/lib/academico/asistencia';
import { NOMBRE_ESTADO_PQR, NOMBRE_TIPO, textoPlazo, type TipoPqr } from '@/lib/academico/comunicacion';
import {
  cargarHijo, cargarHijos, cargarMisPqr, mensajeFamilia, NOMBRE_ESTADO_NOVEDAD, porcentajeAsistencia, presentarPqr,
  type DetalleHijo, type Hijo, type PqrFamilia,
} from '@/lib/academico/familia';

import { AprendizajeFamilia, ColegioFamilia, Parciales, useDetalleFamilia } from './Completo';
import { Gestiones } from './Gestiones';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';
const SECCIONES = ['Notas', 'Aprendizaje', 'Asistencia', 'Gestiones', 'Avisos', 'Colegio', 'Solicitudes'] as const;
type Seccion = (typeof SECCIONES)[number];

export default function FamiliaPage() {
  const [hijos, setHijos] = useState<Hijo[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [actual, setActual] = useState('');
  const [seccion, setSeccion] = useState<Seccion>('Notas');

  useEffect(() => {
    cargarHijos()
      .then((h) => {
        setHijos(h);
        setActual(h[0]?.id ?? '');
      })
      .catch(() => setFallo(true));
  }, []);

  const hijo = hijos?.find((h) => h.id === actual);
  const color = hijo?.institucion.color;

  return (
    <div className="theme-scope min-h-dvh bg-bg text-fg">
      <header className="border-b border-line bg-surface">
        <div aria-hidden="true" className="flex h-1.5" style={color ? { background: color } : undefined}>
          {!color && [0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={`flex-1 ${categoria(i).solido}`} />)}
        </div>
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 px-4 py-3">
          {hijo?.institucion.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={hijo.institucion.logo_url} alt={`Escudo de ${hijo.institucion.nombre}`} className="h-12 w-12 rounded-xl object-contain" />
          ) : (
            <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-xl font-bold text-on-primary">
              {hijo?.institucion.nombre.charAt(0) ?? 'S'}
            </span>
          )}
          <div className="mr-auto min-w-0">
            <p className="text-lg font-bold leading-tight">{hijo?.institucion.nombre ?? 'Portal de familias'}</p>
            <p className="text-xs text-fg-muted">Portal de familias · Stud.ia</p>
          </div>
          <CambiarRol />
          <ThemeToggle />
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 p-4">
        {!hijos && !fallo && <p role="status" className="text-fg-muted">Cargando…</p>}
        {fallo && <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">No se pudo abrir el portal. Revisa tu conexión e intenta de nuevo.</p>}
        {hijos && hijos.length === 0 && (
          <div className="space-y-2 rounded-2xl border border-line bg-surface p-6 text-center">
            <p className="font-semibold">Esta cuenta todavía no está asociada a ningún estudiante.</p>
            <p className="text-sm text-fg-muted">Pide en la secretaría del colegio que vinculen este correo a tu ficha de acudiente.</p>
            <Link href="/dashboard" className="inline-flex min-h-[44px] items-center rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2">
              Volver al inicio
            </Link>
          </div>
        )}
        {hijo && hijos && (
          <>
            <section className="flex flex-wrap items-center gap-3">
              <div className="mr-auto">
                <h1 className="text-2xl font-bold">{hijo.nombre}</h1>
                <p className="text-sm text-fg-muted">
                  {hijo.grupo ? `Grupo ${hijo.grupo} · ` : ''}Tú eres su {hijo.parentesco ? hijo.parentesco.toLowerCase() : 'acudiente'}
                </p>
              </div>
              {hijos.length > 1 && (
                <label className="text-sm text-fg-muted">
                  Estudiante
                  <select className={CAMPO} value={actual} onChange={(e) => setActual(e.target.value)}>
                    {hijos.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </section>
            <nav aria-label="Secciones" className="flex flex-wrap gap-2">
              {SECCIONES.map((s, i) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={seccion === s}
                  onClick={() => setSeccion(s)}
                  className={`min-h-[44px] shrink-0 rounded-xl border px-4 text-sm font-semibold ${seccion === s ? `${categoria(i).fondo} ${categoria(i).texto} ${categoria(i).borde}` : 'border-transparent text-fg-muted hover:bg-surface-2'}`}
                >
                  {s}
                </button>
              ))}
            </nav>
            <Detalle key={hijo.id} hijo={hijo} seccion={seccion} />
          </>
        )}
      </main>
    </div>
  );
}

function Detalle({ hijo, seccion }: { hijo: Hijo; seccion: Seccion }) {
  const completo = useDetalleFamilia(hijo.id);
  const [d, setD] = useState<DetalleHijo | null>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    cargarHijo(hijo.id).then(setD).catch(() => setFallo(true));
  }, [hijo.id]);

  if (seccion === 'Solicitudes') return <Solicitudes hijo={hijo} />;
  if (seccion === 'Gestiones') return <Gestiones estudiante={hijo.id} />;
  if (seccion === 'Aprendizaje' || seccion === 'Colegio') {
    if (completo.fallo) return <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">No se pudo cargar la información. Intenta de nuevo.</p>;
    if (!completo.datos) return <p role="status" className="text-fg-muted">Cargando…</p>;
    return seccion === 'Aprendizaje' ? <AprendizajeFamilia d={completo.datos} /> : <ColegioFamilia d={completo.datos} />;
  }
  if (fallo) return <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">No se pudo cargar la información. Intenta de nuevo.</p>;
  if (!d) return <p role="status" className="text-fg-muted">Cargando…</p>;

  if (seccion === 'Notas') {
    return (
      <div className="space-y-4">
        {completo.datos && <Parciales d={completo.datos} />}
        {d.periodos.length === 0 && <p className={`${CAJA} text-sm text-fg-muted`}>Todavía no hay periodos cerrados.</p>}
        {d.periodos.map((p) => (
          <section key={p.numero} className={CAJA}>
            <h2 className="font-bold text-cat1">{p.nombre}</h2>
            <ul className="divide-y divide-line">
              {p.materias.map((m) => {
                const tono = m.aprobada ? NIVELES[3] : NIVELES[0];
                return (
                  <li key={m.asignatura} className="flex items-center gap-3 py-2">
                    <span className="mr-auto">{m.asignatura}</span>
                    {m.nivel && <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${tono.fondo} ${tono.texto}`}>{m.aprobada ? '✓' : '!'} {m.nivel}</span>}
                    <span className={`min-w-[2.5rem] text-right text-lg font-bold tabular-nums ${tono.texto}`}>{m.valor}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <p className="text-xs text-fg-muted">Las definitivas de periodos cerrados no cambian. Si algo no te parece correcto, preséntalo en «Solicitudes».</p>
      </div>
    );
  }

  if (seccion === 'Asistencia') {
    const pct = porcentajeAsistencia(d.asistencia);
    return (
      <div className="space-y-4">
        <section className={CAJA}>
          <h2 className="font-bold text-cat2">Asistencia a clases</h2>
          {pct === null ? (
            <p className="text-sm text-fg-muted">Todavía no hay clases registradas.</p>
          ) : (
            <>
              <p className="text-3xl font-bold tabular-nums">{pct} %</p>
              <p className="text-sm text-fg-muted">
                {d.asistencia.asistio + d.asistencia.retardo} de {d.asistencia.clases} clases. Faltas: {d.asistencia.falto} · Tardanzas: {d.asistencia.retardo} · Evasiones: {d.asistencia.evasion}
              </p>
              <p className="text-sm">
                Sin justificar: <strong>{d.asistencia.sin_justificar}</strong>. Con {d.umbral} novedades sin justificar el colegio cita al acudiente.
              </p>
            </>
          )}
        </section>
        {d.novedades.length > 0 && (
          <section className={CAJA}>
            <h2 className="font-bold text-cat3">Últimas novedades</h2>
            <ul className="divide-y divide-line text-sm">
              {d.novedades.map((n, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="mr-auto">
                    {fechaCorta(n.fecha)} · {n.asignatura}
                  </span>
                  <span className="rounded-lg bg-cat3/15 px-2 py-1 text-xs font-semibold text-cat3">{NOMBRE_ESTADO_NOVEDAD[n.estado]}</span>
                  <span className={`text-xs ${n.justificada ? 'text-success' : 'text-fg-muted'}`}>{n.justificada ? 'Justificada' : 'Sin justificar'}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="text-xs text-fg-muted">Si una novedad tiene una razón válida, comunícate con coordinación para que la justifiquen.</p>
      </div>
    );
  }

  const hoy = hoyColombia();
  return (
    <div className="space-y-4">
      <section className={CAJA}>
        <h2 className="font-bold text-cat5">Avisos del colegio</h2>
        {d.avisos.length === 0 ? (
          <p className="text-sm text-fg-muted">No hay avisos por ahora.</p>
        ) : (
          <ul className="space-y-3">
            {d.avisos.map((a, i) => (
              <li key={i} className="rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="mr-auto font-semibold">{a.titulo}</p>
                  {a.fecha_evento && (
                    <span className={`rounded-lg px-2 py-1 text-xs font-bold ${a.fecha_evento >= hoy ? 'bg-cat3/15 text-cat3' : 'bg-surface-2 text-fg-muted'}`}>{fechaCorta(a.fecha_evento)}</span>
                  )}
                </div>
                {a.cuerpo && <p className="mt-1 whitespace-pre-line text-sm text-fg-muted">{a.cuerpo}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Solicitudes({ hijo }: { hijo: Hijo }) {
  const [lista, setLista] = useState<PqrFamilia[] | null>(null);
  const [f, setF] = useState<{ tipo: TipoPqr; asunto: string; detalle: string }>({ tipo: 'peticion', asunto: '', detalle: '' });
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(() => {
    cargarMisPqr().then(setLista).catch(() => setAviso('No se pudieron cargar tus solicitudes.'));
  }, []);
  useEffect(cargar, [cargar]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    setAviso('');
    try {
      await presentarPqr(hijo.id, f.tipo, f.asunto, f.detalle);
      setF({ tipo: 'peticion', asunto: '', detalle: '' });
      setAviso('Tu solicitud fue recibida. Aquí verás cuando la respondan.');
      cargar();
    } catch (er) {
      setAviso(mensajeFamilia(er));
    }
    setOcupado(false);
  };
  const hoy = hoyColombia();

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => void enviar(e)} className={CAJA}>
        <h2 className="font-bold text-cat6">Presentar una solicitud sobre este estudiante</h2>
        <label className="block text-sm text-fg-muted">
          Tipo
          <select className={CAMPO} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoPqr })}>
            {(Object.keys(NOMBRE_TIPO) as TipoPqr[]).map((t) => (
              <option key={t} value={t}>
                {NOMBRE_TIPO[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-fg-muted">
          Asunto
          <input className={CAMPO} required minLength={5} maxLength={150} value={f.asunto} onChange={(e) => setF({ ...f, asunto: e.target.value })} />
        </label>
        <label className="block text-sm text-fg-muted">
          Cuéntanos qué pasó o qué necesitas
          <textarea className={`${CAMPO} min-h-[8rem] py-2`} required minLength={10} maxLength={4000} value={f.detalle} onChange={(e) => setF({ ...f, detalle: e.target.value })} />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={ocupado} className="min-h-[44px] rounded-xl bg-primary px-5 text-sm font-bold text-on-primary disabled:opacity-60">
            {ocupado ? 'Enviando…' : 'Enviar solicitud'}
          </button>
          <p role="status" className="text-sm text-fg-muted">{aviso}</p>
        </div>
      </form>

      <section className={CAJA}>
        <h2 className="font-bold">Mis solicitudes</h2>
        {!lista ? (
          <p role="status" className="text-sm text-fg-muted">Cargando…</p>
        ) : lista.length === 0 ? (
          <p className="text-sm text-fg-muted">Todavía no has presentado ninguna.</p>
        ) : (
          <ul className="space-y-3">
            {lista.map((p) => (
              <li key={p.id} className="rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="mr-auto font-semibold">{p.asunto}</p>
                  <span className="rounded-lg bg-cat6/15 px-2 py-1 text-xs font-semibold text-cat6">{NOMBRE_ESTADO_PQR[p.estado]}</span>
                </div>
                <p className="text-xs text-fg-muted">
                  {NOMBRE_TIPO[p.tipo]} · {fechaCorta(p.creada_en.slice(0, 10))} {textoPlazo(p, hoy) && `· ${textoPlazo(p, hoy)}`}
                </p>
                <p className="mt-1 whitespace-pre-line text-sm">{p.detalle}</p>
                {p.respuestas.map((r, i) => (
                  <div key={i} className="mt-2 rounded-lg bg-success/10 p-2 text-sm">
                    <p className="text-xs font-semibold text-success">Respuesta del colegio · {fechaCorta(r.en.slice(0, 10))}</p>
                    <p className="whitespace-pre-line">{r.texto}</p>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
