'use client';

// Lo que completa el portal de familias: notas parciales del periodo abierto, el aprendizaje en la app, y el horario con los docentes.
import { useEffect, useState } from 'react';
import { fechaCorta } from '@/lib/academico/asistencia';
import { NIVELES } from '@/lib/academico/colores';
import { cuadroHorario, DIAS } from '@/lib/academico/estudiante';
import { avanceClase, cargarDetalleFamilia, type DetalleFamilia } from '@/lib/academico/familia';

const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';

export function useDetalleFamilia(estudiante: string) {
  const [datos, setDatos] = useState<DetalleFamilia | null>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    cargarDetalleFamilia(estudiante).then(setDatos).catch(() => setFallo(true));
  }, [estudiante]);
  return { datos, fallo };
}

export function Parciales({ d }: { d: DetalleFamilia }) {
  return (
    <>
      {d.en_curso.map((p) => (
        <section key={p.numero} className={CAJA}>
          <h2 className="font-bold text-cat3">{p.nombre} · en curso (parcial)</h2>
          <ul className="divide-y divide-line">
            {p.materias.map((m) => (
              <li key={m.asignatura}>
                <details>
                  <summary className="flex min-h-[44px] cursor-pointer items-center gap-3 py-2">
                    <span className="mr-auto">{m.asignatura}</span>
                    <span className={`text-lg font-bold tabular-nums ${m.aprobada ? NIVELES[3].texto : NIVELES[0].texto}`}>
                      {m.aprobada ? '✓' : '!'} {m.valor}
                    </span>
                  </summary>
                  <ul className="pb-2 text-sm text-fg-muted">
                    {m.actividades.map((a, i) => (
                      <li key={i} className="flex gap-3 py-1">
                        <span className="mr-auto">{a.nombre}</span>
                        <span>{a.componente}</span>
                        <span className="w-8 text-right tabular-nums">{a.valor ?? '—'}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
          <p className="text-xs text-fg-muted">El periodo sigue abierto: estas notas pueden cambiar.</p>
        </section>
      ))}
    </>
  );
}

export function AprendizajeFamilia({ d }: { d: DetalleFamilia }) {
  if (!d.cuenta_vinculada) return <p className={`${CAJA} text-sm text-fg-muted`}>Todavía no está vinculada la cuenta de Stud.ia del estudiante. Pídelo en la secretaría del colegio.</p>;
  if (d.clases.length === 0) return <p className={`${CAJA} text-sm text-fg-muted`}>El estudiante no está inscrito en ninguna clase de Stud.ia del colegio.</p>;
  return (
    <div className="space-y-4">
      {d.clases.map((c) => {
        const a = avanceClase(c.modulos);
        return (
          <section key={c.nombre} className={CAJA}>
            <h2 className="font-bold text-cat2">{c.nombre}</h2>
            <p className="text-sm text-fg-muted">
              {c.asignatura ? `${c.asignatura} · ` : ''}
              {c.docente ?? 'Docente'} · {c.ultima ? `última actividad ${fechaCorta(c.ultima.slice(0, 10))}` : 'sin actividad todavía'}
            </p>
            <p className="text-sm">
              <strong>{a.completados} de {a.total}</strong> temas completados{a.promedio !== null && <> · puntaje medio <strong>{a.promedio}</strong></>}
            </p>
            <details>
              <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-semibold">Ver los temas</summary>
              <ul className="divide-y divide-line text-sm">
                {c.modulos.map((m, i) => (
                  <li key={i} className="flex items-center gap-3 py-1.5">
                    <span className="mr-auto">{m.titulo}</span>
                    <span className={m.completado ? 'text-success' : 'text-fg-muted'}>{m.completado ? 'Completado' : m.puntaje === null ? 'Sin empezar' : 'En progreso'}</span>
                    <span className="w-8 text-right tabular-nums">{m.puntaje ?? '—'}</span>
                  </li>
                ))}
              </ul>
            </details>
          </section>
        );
      })}
    </div>
  );
}

export function ColegioFamilia({ d }: { d: DetalleFamilia }) {
  const c = cuadroHorario(d.horario);
  return (
    <div className="space-y-4">
      <section className={CAJA}>
        <h2 className="font-bold text-cat4">Docentes</h2>
        <ul className="divide-y divide-line text-sm">
          {d.docentes.map((x) => (
            <li key={x.asignatura} className="flex gap-3 py-2">
              <span className="mr-auto">{x.asignatura}</span>
              <span className="text-fg-muted">{x.docente ?? 'Sin asignar'}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className={`${CAJA} overflow-x-auto`}>
        <h2 className="font-bold text-cat5">Horario</h2>
        {c.horas.length === 0 ? (
          <p className="text-sm text-fg-muted">Todavía no hay horario cargado.</p>
        ) : (
          <table className="w-full min-w-[32rem] text-sm">
            <thead>
              <tr className="text-left text-fg-muted">
                <th scope="col" className="p-1">Hora</th>
                {c.dias.map((dia) => (
                  <th key={dia} scope="col" className="p-1">{DIAS[dia]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {c.horas.map((h) => (
                <tr key={h} className="border-t border-line">
                  <th scope="row" className="p-1 text-left font-normal text-fg-muted">{h}</th>
                  {c.dias.map((dia) => (
                    <td key={dia} className="p-1">{c.celda(dia, h)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
