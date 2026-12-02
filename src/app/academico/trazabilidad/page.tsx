'use client';

// Trazabilidad de un curso: como evolucionan las notas por periodo y como va cada tema de la app en el orden en que se enseña.
import { useEffect, useState } from 'react';
import { alertasModulo, cargarTrazabilidad, type Trazabilidad } from '@/lib/academico/coordinacion';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';

export default function TrazabilidadPage() {
  const { institucion } = useColegio();
  const [asignacion, setAsignacion] = useState('');
  const [d, setD] = useState<Trazabilidad | null>(null);
  const [fallo, setFallo] = useState('');

  useEffect(() => {
    // Se llega con ?asignacion=… desde el seguimiento.
    const pedida = new URLSearchParams(window.location.search).get('asignacion');
    setAsignacion(institucion.asignaciones.find((a) => a.id === pedida)?.id ?? institucion.asignaciones[0]?.id ?? '');
  }, [institucion.asignaciones]);

  useEffect(() => {
    if (!asignacion) return;
    setD(null);
    setFallo('');
    cargarTrazabilidad(asignacion)
      .then(setD)
      .catch((e: { code?: string }) => setFallo(e.code === '42501' ? 'La trazabilidad la ven el docente del curso, la coordinación de su área y rectoría.' : 'No se pudo cargar. Revisa tu conexión.'));
  }, [asignacion]);

  if (institucion.asignaciones.length === 0) return <p className={CAJA}>Todavía no tienes cursos.</p>;
  return (
    <>
      <h1 className="text-2xl font-bold">Trazabilidad del curso</h1>
      <label className="block max-w-md text-sm text-fg-muted">
        Curso y asignatura
        <select className={CAMPO} value={asignacion} onChange={(e) => setAsignacion(e.target.value)}>
          {institucion.asignaciones.map((a) => (
            <option key={a.id} value={a.id}>
              {nombreGrupo(a.grado, a.letra)} · {a.asignatura}
              {a.docente ? ` · ${a.docente}` : ''}
            </option>
          ))}
        </select>
      </label>
      {!d ? <p role="status" className="text-fg-muted">{fallo || 'Calculando…'}</p> : <Detalle d={d} />}
    </>
  );
}

function Detalle({ d }: { d: Trazabilidad }) {
  return (
    <>
      <section className={CAJA}>
        <h2 className="font-bold text-cat1">Definitivas por periodo</h2>
        {d.periodos.length === 0 ? (
          <p className="text-sm text-fg-muted">Todavía no hay notas.</p>
        ) : (
          <ul className="space-y-2">
            {d.periodos.map((p) => (
              <li key={p.numero} className="flex items-center gap-3 text-sm">
                <span className="w-28 shrink-0">
                  {p.nombre}
                  {!p.cerrado && ' (parcial)'}
                </span>
                <span className="h-3 flex-1 rounded-full bg-surface-2">
                  <span className="block h-3 rounded-full bg-cat1" style={{ width: `${p.promedio}%` }} />
                </span>
                <span className="w-10 text-right font-bold tabular-nums">{p.promedio}</span>
                <span className="w-32 text-right text-fg-muted">{p.reprobados} de {p.total} por debajo</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={CAJA}>
        <h2 className="font-bold text-cat2">Recorrido de temas en la app</h2>
        {!d.clase ? (
          <p className="text-sm text-fg-muted">Este curso no está conectado a una clase de Stud.ia. Se conecta en «Aprendizaje».</p>
        ) : (
          <>
            <p className="text-sm text-fg-muted">
              Clase «{d.clase}». {d.con_cuenta} de {d.estudiantes} estudiantes tienen cuenta vinculada; las cifras son solo de ellos.
              {d.con_cuenta < 5 && ' Con tan pocos, no permiten sacar conclusiones.'}
            </p>
            <ol className="space-y-2">
              {d.modulos.map((m, i) => {
                const alertas = alertasModulo(m, i > 0 ? d.modulos[i - 1] : null, d.con_cuenta);
                return (
                  <li key={m.id} className="rounded-xl border border-line p-3 text-sm">
                    <p className="font-semibold">
                      {i + 1}. {m.titulo}
                    </p>
                    <p className="text-fg-muted">
                      {m.intentaron} lo intentaron · {m.completaron} lo completaron · puntaje {m.puntaje ?? '—'} · intentos {m.intentos ?? '—'} · aciertos {m.aciertos !== null ? `${m.aciertos} %` : '—'}
                    </p>
                    {alertas.length > 0 && (
                      <p className="mt-1 flex flex-wrap gap-1">
                        {alertas.map((a) => (
                          <span key={a} className="rounded-lg bg-cat3/15 px-2 py-1 text-xs font-semibold text-cat3">{a}</span>
                        ))}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </section>

      {d.conceptos.length > 0 && (
        <section className={CAJA}>
          <h2 className="font-bold text-cat5">Conceptos con menos aciertos</h2>
          <ul className="divide-y divide-line text-sm">
            {d.conceptos.map((c) => (
              <li key={c.concepto} className="flex gap-3 py-2">
                <span className="mr-auto">{c.concepto}</span>
                <span className="text-fg-muted">{c.respuestas} respuestas</span>
                <span className={`w-14 text-right font-bold tabular-nums ${c.aciertos < 60 ? 'text-n1' : ''}`}>{c.aciertos} %</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-xs text-fg-muted">Las señales ayudan a decidir si conviene reordenar temas o cambiar la forma de enseñarlos; no prueban la causa.</p>
    </>
  );
}
