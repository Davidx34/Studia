'use client';

// Seguimiento de coordinacion: que se ha registrado en cada curso del area, resultados, uso de la app y estudiantes en riesgo.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { alertasCurso, cargarSeguimiento, resumenSeguimiento, type Seguimiento } from '@/lib/academico/coordinacion';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';
const fecha = (d: string | null) => (d ? new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : '—');

export default function CoordinacionPage() {
  const { institucion } = useColegio();
  const [periodo, setPeriodo] = useState(() => (institucion.periodos.find((p) => !p.cerrado) ?? institucion.periodos[0])?.id ?? '');
  const [d, setD] = useState<Seguimiento | null>(null);
  const [fallo, setFallo] = useState('');
  const [soloAlertas, setSoloAlertas] = useState(true);
  const [buscar, setBuscar] = useState('');

  useEffect(() => {
    if (!periodo) return;
    setD(null);
    cargarSeguimiento(institucion.id, periodo)
      .then(setD)
      .catch((e: { code?: string }) => setFallo(e.code === '42501' ? 'El seguimiento lo ven rectoría y coordinación.' : 'No se pudo cargar. Revisa tu conexión.'));
  }, [institucion.id, periodo]);

  const hoy = new Date();
  const q = buscar.trim().toLowerCase();
  const cursos = d?.cursos.filter((c) => (!soloAlertas || alertasCurso(c, hoy).length > 0) && (!q || `${c.asignatura} ${c.docente ?? ''} ${nombreGrupo(c.grado, c.letra)}`.toLowerCase().includes(q))) ?? [];
  const r = d ? resumenSeguimiento(d.cursos, hoy) : null;

  return (
    <>
      <h1 className="text-2xl font-bold">Seguimiento de coordinación</h1>
      <p className="text-sm text-fg-muted">
        {d && d.alcance.length > 0 ? `Tus áreas: ${d.alcance.join(', ')}. ` : ''}Muestra lo que se ha registrado y cómo van los resultados, para saber dónde acompañar. No califica a los docentes.
      </p>
      <label className="block max-w-xs text-sm text-fg-muted">
        Periodo
        <select className={CAMPO} value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
          {institucion.periodos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
              {p.cerrado ? ' (cerrado)' : ''}
            </option>
          ))}
        </select>
      </label>

      {!d || !r ? (
        <p role="status" className="text-fg-muted">{fallo || 'Calculando…'}</p>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Cursos', r.cursos, 'text-cat1'],
              ['Con algo por revisar', r.conAlertas, 'text-cat3'],
              ['Promedio general', r.promedio ?? '—', 'text-cat2'],
              ['Conectados a la app', r.vinculados, 'text-cat4'],
            ].map(([t, v, color]) => (
              <div key={t as string} className="rounded-2xl border border-line bg-surface p-3">
                <p className="text-xs text-fg-muted">{t}</p>
                <p className={`text-3xl font-bold tabular-nums ${color}`}>{v}</p>
              </div>
            ))}
          </section>

          <section className={CAJA}>
            <h2 className="font-bold text-cat1">Cursos</h2>
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-[14rem] text-sm text-fg-muted">
                Buscar por curso, materia o docente
                <input className={CAMPO} value={buscar} onChange={(e) => setBuscar(e.target.value)} />
              </label>
              <label className="flex min-h-[44px] items-center gap-3 text-sm">
                <input type="checkbox" className="h-5 w-5" checked={soloAlertas} onChange={(e) => setSoloAlertas(e.target.checked)} />
                Solo con algo por revisar
              </label>
            </div>
            <p className="text-xs text-fg-muted">{cursos.length} cursos{cursos.length > 60 ? ', se muestran 60: usa la búsqueda' : ''}.</p>
            <ul className="space-y-2">
              {cursos.slice(0, 60).map((c) => {
                const alertas = alertasCurso(c, hoy);
                return (
                  <li key={c.asignacion} className="space-y-1 rounded-xl border border-line p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="mr-auto font-semibold">
                        {nombreGrupo(c.grado, c.letra)} · {c.asignatura} <span className="font-normal text-fg-muted">· {c.docente ?? 'sin docente'}</span>
                      </p>
                      <Link href={`/academico/trazabilidad?asignacion=${c.asignacion}`} className="inline-flex min-h-[44px] items-center rounded-xl border border-line-strong px-3 text-sm hover:bg-surface-2">
                        Ver trazabilidad
                      </Link>
                    </div>
                    <p className="text-fg-muted">
                      {c.actividades} actividades · {c.notas} notas (última {fecha(c.ultima_nota)}) · {c.clases} clases con asistencia (última {fecha(c.ultima_clase)}) · {c.comunicados} comunicados
                    </p>
                    <p className="text-fg-muted">
                      Promedio {c.promedio ?? '—'} · {c.reprobados} de {c.con_nota} por debajo · App: {c.vinculada ? `${c.modulos} temas, ${c.activos} activos, puntaje ${c.puntaje_app ?? '—'}` : 'sin conectar'}
                    </p>
                    {alertas.length > 0 && (
                      <p className="flex flex-wrap gap-1">
                        {alertas.map((a) => (
                          <span key={a} className="rounded-lg bg-cat3/15 px-2 py-1 text-xs font-semibold text-cat3">{a}</span>
                        ))}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={`${CAJA} overflow-x-auto`}>
            <h2 className="font-bold text-cat5">Estudiantes en riesgo ({d.riesgo.length})</h2>
            <p className="text-xs text-fg-muted">
              {d.minimo === 1 ? 'La materia de tu alcance' : 'Dos o más materias del alcance'} por debajo de la nota de aprobación en este periodo.{d.riesgo.length === 100 && ' Se muestran los 100 con más dificultad.'}
            </p>
            {d.riesgo.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-fg-muted">
                    <th scope="col">Estudiante</th>
                    <th scope="col">Grupo</th>
                    <th scope="col" className="text-center">Materias</th>
                    <th scope="col" className="text-center">Promedio</th>
                    <th scope="col" className="text-center">Faltas sin justificar</th>
                    <th scope="col" className="text-center">Observaciones</th>
                  </tr>
                </thead>
                <tbody>
                  {d.riesgo.map((e) => (
                    <tr key={e.id} className="border-t border-line">
                      <th scope="row" className="py-1 text-left font-normal">{e.nombre}</th>
                      <td>{e.grupo}</td>
                      <td className="text-center font-bold tabular-nums text-n1">{e.reprobadas}</td>
                      <td className="text-center tabular-nums">{e.promedio}</td>
                      <td className="text-center tabular-nums">{e.faltas}</td>
                      <td className="text-center tabular-nums">{e.observaciones}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </>
  );
}
