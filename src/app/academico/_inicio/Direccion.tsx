'use client';

// Tablero de rectoria y coordinacion: prioridades, resultados, cursos por docente y estudiantes en riesgo. Cada quien ve su alcance.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { cargarSeguimiento, type Seguimiento } from '@/lib/academico/coordinacion';
import { cifrasDe, porDocente } from '@/lib/academico/inicio';
import { nombreGrupo } from '@/lib/academico/notas';
import { filtrar, type Nota } from '@/lib/academico/reporteGrafico';
import { asistenciaDe, cargarTablero, prioridades, type Tablero } from '@/lib/academico/tablero';
import { Barras, Caja, Calor, coma, Indicador, Lista, Tendencia } from '../reportes/Bloques';
import { Ficha } from '../reportes/Interactivo';
import { Detalle } from './Comunes';

export interface PropsDireccion {
  institucion: string;
  periodo: { id: string; nombre: string };
  notas: Nota[];
  antes: Nota[];
  corte: number;
  maximo: number;
  serie: { etiqueta: string; v: number | null }[];
}

export function Direccion({ institucion, periodo, notas, antes, corte, maximo, serie }: PropsDireccion) {
  const [grado, setGrado] = useState<number | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [tablero, setTablero] = useState<Tablero | null>(null);
  const [seguimiento, setSeguimiento] = useState<Seguimiento | null>(null);
  const [todos, setTodos] = useState(false);
  // Secretaria no tiene seguimiento de cursos: el bloque no se muestra.
  const [sinSeguimiento, setSinSeguimiento] = useState(false);

  useEffect(() => {
    let vivo = true;
    setTablero(null);
    setSeguimiento(null);
    setSinSeguimiento(false);
    // El tablero general no lo ve la coordinacion de area: en ese caso se omite.
    cargarTablero(institucion, periodo.id).then((t) => vivo && setTablero(t)).catch(() => undefined);
    cargarSeguimiento(institucion, periodo.id).then((s) => vivo && setSeguimiento(s)).catch(() => vivo && setSinSeguimiento(true));
    return () => {
      vivo = false;
    };
  }, [institucion, periodo.id]);

  const grados = Array.from(new Set(notas.map((x) => x.grado))).sort((a, b) => a - b);
  const ahora = filtrar(notas, grado, '');
  const previas = filtrar(antes, grado, '');
  const c = cifrasDe(ahora, corte);
  const p = cifrasDe(previas, corte);
  const comparar = (x: Nota) => (grado === null ? `${x.grado}.º` : x.curso);
  const lista = tablero ? prioridades(tablero) : [];
  const docentes = seguimiento ? porDocente(seguimiento.cursos.filter((x) => grado === null || x.grado === grado), new Date()) : null;
  const asistencia = tablero ? asistenciaDe(tablero.asistencia.actual) : null;

  return (
    <div className="grid gap-3 lg:grid-cols-12">
      {lista.length > 0 && (
        <Caja titulo="Lo que pide atención" detalle="De todo el colegio">
          <ul className="grid gap-2 lg:grid-cols-2">
            {lista.slice(0, 6).map((x) => (
              <li key={x.titulo}>
                <Link href={x.href} className="flex h-full items-center gap-3 rounded-xl border border-line p-3 text-sm hover:bg-surface-2">
                  <span className={`rounded-lg px-2 py-1 text-xs font-bold ${x.nivel === 'alta' ? 'bg-danger/15 text-danger' : 'bg-accent/15 text-accent-text'}`}>{x.nivel === 'alta' ? 'Alta' : 'Media'}</span>
                  <span>
                    <span className="block font-semibold">{x.titulo}</span>
                    <span className="block text-fg-muted">{x.detalle}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Caja>
      )}

      <div role="group" aria-label="Filtrar por grado" className="flex flex-wrap gap-1 lg:col-span-12">
        {[null, ...grados].map((g) => (
          <button key={g ?? 'todos'} type="button" aria-pressed={g === grado} onClick={() => setGrado(g)} className={`min-h-[40px] rounded-xl border px-3 text-sm ${g === grado ? 'border-primary bg-primary/10 font-semibold text-primary-text' : 'border-line bg-surface text-fg-muted'}`}>
            {g === null ? 'Todos los grados' : `${g}.º`}
          </button>
        ))}
      </div>

      <Indicador titulo="Promedio" valor={c.promedio} antes={p.promedio} subirEsBueno detalle="de las definitivas" />
      <Indicador titulo="Notas por debajo" valor={c.debajo} antes={p.debajo} sufijo=" %" detalle={`bajo ${corte}`} />
      <Indicador titulo="Con 3 o más perdidas" valor={c.graves} antes={p.graves} detalle="estudiantes" />
      {asistencia !== null && grado === null ? (
        <Indicador titulo="Asistencia (30 días)" valor={asistencia} sufijo=" %" detalle="todo el colegio" />
      ) : (
        <Indicador titulo="Con alguna perdida" valor={c.conDificultad} antes={p.conDificultad} detalle="estudiantes" />
      )}

      <Caja titulo={grado === null ? 'Promedio por grado' : `Promedio por curso de ${grado}.º`} ancho="medio">
        <Barras notas={ahora} por={comparar} corte={corte} maximo={maximo} abrir={setAbierto} />
      </Caja>
      <Caja titulo="Promedio por periodo" detalle={grado === null ? undefined : 'todos los grados'} ancho="medio">
        <Tendencia serie={serie} corte={corte} />
      </Caja>
      <Caja titulo="Dónde está la dificultad" detalle="En rojo, por debajo de la nota para aprobar">
        <Calor notas={ahora} por={comparar} corte={corte} maximo={maximo} />
      </Caja>

      {!sinSeguimiento && <Caja titulo="Cursos por docente" detalle="Hechos de lo registrado; no califica a nadie">
        {!docentes ? (
          <p role="status" className="text-sm text-fg-muted">Calculando…</p>
        ) : (
          <>
            <ul className="divide-y divide-line text-sm">
              {docentes.slice(0, todos ? undefined : 8).map((d) => (
                <li key={d.nombre}>
                  <details>
                    <summary className="flex min-h-[44px] cursor-pointer flex-wrap items-center gap-3 py-2">
                      <span className="mr-auto font-semibold">{d.nombre}</span>
                      <span className="text-fg-muted">{d.cursos.length} {d.cursos.length === 1 ? 'curso' : 'cursos'}</span>
                      <span className="tabular-nums">promedio {coma(d.promedio)}</span>
                      <span className="tabular-nums text-fg-muted">{d.debajo === null ? '—' : `${d.debajo} %`} por debajo</span>
                      <span className={`rounded-lg px-2 py-1 text-xs font-bold ${d.porRevisar ? 'bg-accent/15 text-accent-text' : 'bg-success/15 text-success'}`}>{d.porRevisar ? `${d.porRevisar} por revisar` : 'al día'}</span>
                    </summary>
                    <ul className="mb-2 space-y-1 pl-4">
                      {d.cursos.map((x) => (
                        <li key={x.asignacion} className="flex flex-wrap items-center gap-2">
                          <Link href={`/academico/trazabilidad?asignacion=${x.asignacion}`} className="min-h-[32px] text-primary-text underline underline-offset-2">
                            {nombreGrupo(x.grado, x.letra)} · {x.asignatura}
                          </Link>
                          <span className="text-fg-muted">promedio {coma(x.promedio)}{x.vinculada ? ` · app: ${x.activos} activos` : ' · sin app'}</span>
                          {x.alertas.map((a) => (
                            <span key={a} className="rounded-lg bg-accent/15 px-2 py-0.5 text-xs text-accent-text">{a}</span>
                          ))}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
            {docentes.length > 8 && (
              <button type="button" onClick={() => setTodos((t) => !t)} className="mt-2 text-sm text-primary-text underline underline-offset-2">
                {todos ? 'Ver menos' : `Ver los ${docentes.length}`}
              </button>
            )}
          </>
        )}
      </Caja>}

      <Caja titulo="Estudiantes en riesgo" detalle={periodo.nombre}>
        <Lista notas={ahora} corte={corte} soloRiesgo tope={10} />
      </Caja>

      {abierto && <Detalle titulo={`Estudiantes de ${abierto}`} notas={ahora.filter((x) => comparar(x) === abierto)} corte={corte} cerrar={() => setAbierto(null)} />}
      <Ficha />
    </div>
  );
}
