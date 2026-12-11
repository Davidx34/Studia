'use client';

// Portal del estudiante en el colegio: mis notas, mi desempeno, mi horario, mis docentes y los avisos. Solo lectura y solo lo mio.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CambiarRol } from '@/components/ui/CambiarRol';
import { AccesoCorreo } from '@/components/correo/AccesoCorreo';
import { LogoutButton } from '@/components/LogoutButton';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { fechaCorta, hoyColombia } from '@/lib/academico/asistencia';
import { categoria, tonoNivel } from '@/lib/academico/colores';
import { NOMBRE_ESTADO_CITA, porcentajeAsistencia } from '@/lib/academico/familia';
import { misComunicados, type ComunicadoEstudiante } from '@/lib/academico/permisos';
import { cargarMiResumen, cuadroHorario, DIAS, indiceNivel, materiasEnRiesgo, periodoActual, promedioPeriodo, tendencia, type Resumen } from '@/lib/academico/estudiante';

const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';
const SECCIONES = ['Resumen', 'Notas', 'Horario', 'Mi colegio'] as const;
type Seccion = (typeof SECCIONES)[number];

export default function EstudiantePage() {
  const [r, setR] = useState<Resumen | null | undefined>(undefined);
  const [fallo, setFallo] = useState(false);
  const [seccion, setSeccion] = useState<Seccion>('Resumen');

  useEffect(() => {
    cargarMiResumen().then(setR).catch(() => setFallo(true));
  }, []);

  const color = r?.yo.institucion.color;
  return (
    <div className="theme-scope min-h-dvh bg-bg text-fg">
      <header className="border-b border-line bg-surface">
        <div aria-hidden="true" className="flex h-1.5" style={color ? { background: color } : undefined}>
          {!color && [0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={`flex-1 ${categoria(i).solido}`} />)}
        </div>
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 px-4 py-3">
          {r?.yo.institucion.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={r.yo.institucion.logo_url} alt={`Escudo de ${r.yo.institucion.nombre}`} className="h-12 w-12 rounded-xl object-contain" />
          ) : (
            <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-xl font-bold text-on-primary">{r?.yo.institucion.nombre.charAt(0) ?? 'S'}</span>
          )}
          <div className="mr-auto min-w-0">
            <p className="text-lg font-bold leading-tight">{r?.yo.institucion.nombre ?? 'Mi colegio'}</p>
            <p className="text-xs text-fg-muted">Estudiante · Stud.ia</p>
          </div>
          <ThemeToggle />
          <AccesoCorreo />
          <CambiarRol />
          <LogoutButton />
          <Link href="/dashboard" className="inline-flex min-h-[44px] items-center rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2">
            Ir a aprendizaje
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 p-4">
        {r === undefined && !fallo && <p role="status" className="text-fg-muted">Cargando…</p>}
        {fallo && <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">No se pudo abrir tu portal. Revisa tu conexión e intenta de nuevo.</p>}
        {r === null && (
          <div className="space-y-2 rounded-2xl border border-line bg-surface p-6 text-center">
            <p className="font-semibold">Esta cuenta todavía no está vinculada a un estudiante del colegio.</p>
            <p className="text-sm text-fg-muted">Pide en la secretaría que vinculen tu correo a tu ficha.</p>
          </div>
        )}
        {r && (
          <>
            <section>
              <h1 className="text-2xl font-bold">{r.yo.nombre}</h1>
              <p className="text-sm text-fg-muted">Grupo {r.yo.grupo} · {r.yo.anio}</p>
            </section>
            <nav aria-label="Secciones" className="flex gap-2 overflow-x-auto pb-1">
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
            {seccion === 'Resumen' && <ResumenTab r={r} />}
            {seccion === 'Notas' && <NotasTab r={r} />}
            {seccion === 'Horario' && <HorarioTab r={r} />}
            {seccion === 'Mi colegio' && <ColegioTab r={r} />}
          </>
        )}
      </main>
    </div>
  );
}

function Valor({ valor, r }: { valor: number; r: Resumen }) {
  const i = indiceNivel(r.niveles, valor);
  const tono = i < 0 ? (valor >= r.yo.nota_aprobacion ? tonoNivel(3, 4) : tonoNivel(0, 4)) : tonoNivel(i, r.niveles.length);
  return <span className={`min-w-[2.5rem] text-right text-lg font-bold tabular-nums ${tono.texto}`}>{valor}</span>;
}

function ResumenTab({ r }: { r: Resumen }) {
  const actual = periodoActual(r.periodos);
  const prom = actual === null ? null : promedioPeriodo(r.materias, actual);
  const riesgo = actual === null ? [] : materiasEnRiesgo(r.materias, actual, r.yo.nota_aprobacion);
  const nombre = r.periodos.find((p) => p.numero === actual)?.nombre;
  const pct = porcentajeAsistencia(r.asistencia);
  const abierto = r.periodos.find((p) => p.numero === actual)?.cerrado === false;
  return (
    <div className="space-y-4">
      <section className={CAJA}>
        <h2 className="font-bold text-cat1">Mi promedio · {nombre ?? 'sin periodo'}</h2>
        {prom === null ? <p className="text-sm text-fg-muted">Todavía no hay notas en este periodo.</p> : <p className="text-4xl font-bold tabular-nums">{prom}</p>}
        {abierto && prom !== null && <p className="text-xs text-fg-muted">Es parcial: el periodo sigue abierto y puede cambiar.</p>}
      </section>
      <section className={CAJA}>
        <h2 className="font-bold text-cat2">Materias por reforzar</h2>
        {riesgo.length === 0 ? (
          <p className="text-sm text-fg-muted">Ninguna materia por debajo de {r.yo.nota_aprobacion}. ¡Sigue así!</p>
        ) : (
          <ul className="divide-y divide-line">
            {riesgo.map((x) => (
              <li key={x.asignatura} className="flex items-center gap-3 py-2">
                <span className="mr-auto">{x.asignatura}</span>
                <span className="text-sm text-fg-muted">te faltan {r.yo.nota_aprobacion - x.valor} para {r.yo.nota_aprobacion}</span>
                <Valor valor={x.valor} r={r} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={CAJA}>
        <h2 className="font-bold text-cat3">Asistencia</h2>
        {pct === null ? (
          <p className="text-sm text-fg-muted">Todavía no hay clases registradas.</p>
        ) : (
          <p>
            <strong className="text-2xl tabular-nums">{pct} %</strong> <span className="text-sm text-fg-muted">· {r.asistencia.falto} faltas · {r.asistencia.retardo} tardanzas · {r.asistencia.sin_justificar} sin justificar</span>
          </p>
        )}
      </section>
      {r.citaciones.some((c) => c.estado === 'pendiente') && (
        <section className={`${CAJA} border-cat5`}>
          <h2 className="font-bold text-cat5">Tienes una citación pendiente</h2>
          {r.citaciones.filter((c) => c.estado === 'pendiente').map((c, i) => (
            <p key={i} className="text-sm">
              {c.motivo}
              {c.fecha_cita && ` · ${new Date(c.fecha_cita).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}`}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}

function NotasTab({ r }: { r: Resumen }) {
  const [abierta, setAbierta] = useState('');
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">Toca una materia para ver sus actividades. Las notas del periodo abierto son parciales.</p>
      {r.materias.map((m) => {
        const t = tendencia(m);
        const act = m.actividades;
        return (
          <section key={m.asignatura} className={CAJA}>
            <button type="button" aria-expanded={abierta === m.asignatura} onClick={() => setAbierta(abierta === m.asignatura ? '' : m.asignatura)} className="flex min-h-[44px] w-full flex-wrap items-center gap-3 text-left">
              <span className="mr-auto">
                <span className="block font-semibold">{m.asignatura}</span>
                <span className="block text-xs text-fg-muted">{m.docente ?? 'Sin docente asignado'}</span>
              </span>
              {t !== null && t !== 0 && <span className={`text-sm font-semibold ${t > 0 ? 'text-success' : 'text-danger'}`}>{t > 0 ? '▲' : '▼'} {Math.abs(t)}</span>}
              {m.periodos.map((p) => (
                <span key={p.numero} className="text-center text-xs text-fg-muted">
                  P{p.numero}{!p.cerrado && '*'}
                  <span className="block">
                    <Valor valor={p.valor} r={r} />
                  </span>
                </span>
              ))}
            </button>
            {abierta === m.asignatura && (
              <div className="border-t border-line pt-2">
                {act.length === 0 ? (
                  <p className="text-sm text-fg-muted">No hay actividades en el periodo abierto.</p>
                ) : (
                  <ul className="divide-y divide-line text-sm">
                    {act.map((a, i) => (
                      <li key={i} className="flex items-center gap-3 py-1.5">
                        <span className="mr-auto">{a.nombre}</span>
                        <span className="text-xs text-fg-muted">{a.componente} · P{a.periodo}</span>
                        {a.valor === null ? <span className="min-w-[2.5rem] text-right text-fg-muted">—</span> : <Valor valor={a.valor} r={r} />}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        );
      })}
      <p className="text-xs text-fg-muted">* Periodo abierto (parcial). Las definitivas de periodos cerrados no cambian.</p>
    </div>
  );
}

function HorarioTab({ r }: { r: Resumen }) {
  const c = cuadroHorario(r.horario);
  if (c.horas.length === 0) return <p className={`${CAJA} text-sm text-fg-muted`}>Todavía no hay horario cargado para tu grupo.</p>;
  return (
    <section className={`${CAJA} overflow-x-auto`}>
      <h2 className="font-bold text-cat3">Mi horario · {r.yo.grupo}</h2>
      <table className="w-full min-w-[32rem] text-sm">
        <thead>
          <tr className="text-left text-fg-muted">
            <th scope="col" className="p-1">Hora</th>
            {c.dias.map((d) => (
              <th key={d} scope="col" className="p-1">{DIAS[d]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {c.horas.map((h) => (
            <tr key={h} className="border-t border-line">
              <th scope="row" className="p-1 text-left font-normal text-fg-muted">{h}</th>
              {c.dias.map((d) => (
                <td key={d} className="p-1">{c.celda(d, h)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ColegioTab({ r }: { r: Resumen }) {
  const hoy = hoyColombia();
  const [comunicados, setComunicados] = useState<ComunicadoEstudiante[]>([]);
  useEffect(() => {
    misComunicados().then(setComunicados).catch(() => setComunicados([]));
  }, []);
  return (
    <div className="space-y-4">
      <section className={CAJA}>
        <h2 className="font-bold text-cat4">Mis docentes</h2>
        <ul className="divide-y divide-line text-sm">
          {r.materias.map((m) => (
            <li key={m.asignatura} className="flex items-center gap-3 py-2">
              <span className="mr-auto">{m.asignatura}</span>
              <span className="text-fg-muted">{m.docente ?? 'Sin asignar'}</span>
            </li>
          ))}
        </ul>
      </section>
      {comunicados.length > 0 && (
        <section className={CAJA}>
          <h2 className="font-bold text-cat1">Comunicados de mis docentes</h2>
          <ul className="space-y-3">
            {comunicados.map((c, i) => (
              <li key={i} className="rounded-xl border border-line p-3">
                <p className="font-semibold">{c.titulo}</p>
                <p className="text-xs text-fg-muted">{c.asignatura} · {fechaCorta(c.en.slice(0, 10))}</p>
                {c.cuerpo && <p className="mt-1 whitespace-pre-line text-sm">{c.cuerpo}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className={CAJA}>
        <h2 className="font-bold text-cat5">Avisos del colegio</h2>
        {r.avisos.length === 0 ? (
          <p className="text-sm text-fg-muted">No hay avisos por ahora.</p>
        ) : (
          <ul className="space-y-3">
            {r.avisos.map((a, i) => (
              <li key={i} className="rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="mr-auto font-semibold">{a.titulo}</p>
                  {a.fecha_evento && <span className={`rounded-lg px-2 py-1 text-xs font-bold ${a.fecha_evento >= hoy ? 'bg-cat3/15 text-cat3' : 'bg-surface-2 text-fg-muted'}`}>{fechaCorta(a.fecha_evento)}</span>}
                </div>
                {a.cuerpo && <p className="mt-1 whitespace-pre-line text-sm text-fg-muted">{a.cuerpo}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {r.citaciones.length > 0 && (
        <section className={CAJA}>
          <h2 className="font-bold text-cat6">Mis citaciones</h2>
          <ul className="divide-y divide-line text-sm">
            {r.citaciones.map((c, i) => (
              <li key={i} className="py-2">
                <p className="font-semibold">{c.motivo}</p>
                <p className="text-fg-muted">{NOMBRE_ESTADO_CITA[c.estado]}{c.fecha_cita && ` · ${new Date(c.fecha_cita).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}`}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
