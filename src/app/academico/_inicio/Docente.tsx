'use client';

// Tablero del docente: que tiene pendiente, como va cada curso y quien necesita apoyo. Tocar un curso filtra lo de abajo.
import { useState } from 'react';
import Link from 'next/link';
import { bajaron, cifrasDe, tarjetasCurso } from '@/lib/academico/inicio';
import type { Nota } from '@/lib/academico/reporteGrafico';
import { porcentaje, total, type FilaResumen, type Nivel } from '@/lib/academico/reportes';
import { Caja, coma, Franja, Indicador, Lista, Niveles, Tendencia } from '../reportes/Bloques';
import { Ficha } from '../reportes/Interactivo';

const BOTON = 'inline-flex min-h-[40px] items-center rounded-lg border border-line-strong px-3 text-sm font-medium hover:bg-surface-2';

export interface PropsDocente {
  filas: FilaResumen[];
  notas: Nota[];
  antes: Nota[];
  corte: number;
  maximo: number;
  niveles: Nivel[];
  periodo: { id: string; nombre: string };
  serie: { etiqueta: string; v: number | null }[];
}

export function Docente({ filas, notas, antes, corte, maximo, niveles, periodo, serie }: PropsDocente) {
  const [elegido, setElegido] = useState<string | null>(null);
  const cursos = tarjetasCurso(filas, notas, antes, corte);
  const curso = cursos.find((c) => c.asignacion === elegido) ?? null;
  // Solo las notas de los cursos que dicta.
  const mias = (lista: Nota[]) => lista.filter((x) => (curso ? [curso] : cursos).some((c) => c.curso === x.curso && c.asignatura === x.asignatura));
  const ahora = mias(notas);
  const previas = mias(antes);
  const c = cifrasDe(ahora, corte);
  const p = cifrasDe(previas, corte);
  const todo = total(curso ? filas.filter((f) => f.asignacion === curso.asignacion) : filas);
  const pendientes = cursos.filter((x) => x.faltan > 0).sort((a, b) => b.faltan - a.faltan);
  const caidas = bajaron(ahora, previas, corte);

  return (
    <div className="grid gap-3 lg:grid-cols-12">
      <Caja titulo="Para hacer" detalle={periodo.nombre}>
        {pendientes.length === 0 ? (
          <p className="text-sm text-fg-muted">Todas las notas de tus actividades están registradas.</p>
        ) : (
          <ul className="divide-y divide-line">
            {pendientes.slice(0, 5).map((x) => (
              <li key={x.asignacion} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="mr-auto">
                  <strong>{x.curso}</strong> · {x.asignatura}: {x.faltan === 1 ? 'falta 1 nota' : `faltan ${x.faltan} notas`}
                </span>
                <Link className={BOTON} href={`/academico/planilla?asignacion=${x.asignacion}&periodo=${periodo.id}`}>
                  Registrar
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Link className={BOTON} href="/academico/asistencia">Tomar asistencia</Link>
          <Link className={BOTON} href="/academico/observador">Anotar en el observador</Link>
          <Link className={BOTON} href="/academico/comunicados">Enviar comunicado</Link>
          <Link className={BOTON} href="/academico/reportes">Reportes gráficos</Link>
        </div>
      </Caja>

      <Caja titulo="Mis cursos" detalle="Toca un curso para ver solo lo suyo">
        {cursos.length === 0 && <p className="text-sm text-fg-muted">Aún no tienes cursos asignados en este periodo.</p>}
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cursos.map((x) => {
            const activo = x.asignacion === elegido;
            return (
              <li key={x.asignacion}>
                <button type="button" aria-pressed={activo} onClick={() => setElegido(activo ? null : x.asignacion)} className={`w-full space-y-2 rounded-xl border p-3 text-left ${activo ? 'border-primary bg-primary/10' : 'border-line hover:bg-surface-2'}`}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{x.curso} · {x.asignatura}</span>
                    <span className="text-2xl font-semibold tabular-nums">{coma(x.promedio)}</span>
                  </span>
                  <Franja nombres={niveles.map((n) => n.nombre)} cuentas={x.niveles} />
                  <span className="block text-xs text-fg-muted">
                    {x.estudiantes} estudiantes · {x.debajo} por debajo · {x.registrado} % registrado
                    {x.cambio !== null && x.cambio !== 0 && <span className={x.cambio > 0 ? 'text-success' : 'text-danger'}> · {x.cambio > 0 ? '▲' : '▼'} {coma(Math.abs(x.cambio))}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Caja>

      {curso && (
        <p className="flex flex-wrap items-center gap-3 text-sm lg:col-span-12">
          <span className="mr-auto">Mostrando <strong>{curso.curso} · {curso.asignatura}</strong></span>
          <Link className={BOTON} href={`/academico/planilla?asignacion=${curso.asignacion}&periodo=${periodo.id}`}>Abrir planilla</Link>
          <Link className={BOTON} href={`/academico/trazabilidad?asignacion=${curso.asignacion}`}>Ver aprendizaje</Link>
          <button type="button" className={BOTON} onClick={() => setElegido(null)}>Ver todos</button>
        </p>
      )}

      <Indicador titulo="Promedio" valor={c.promedio} antes={p.promedio} subirEsBueno detalle="de las definitivas" />
      <Indicador titulo="Notas por debajo" valor={c.debajo} antes={p.debajo} sufijo=" %" detalle={`bajo ${corte}`} />
      <Indicador titulo="Necesitan apoyo" valor={c.conDificultad} antes={p.conDificultad} detalle="estudiantes con alguna por debajo" />
      <Indicador titulo="Notas registradas" valor={porcentaje(todo.puestas, todo.esperadas)} sufijo=" %" detalle={`faltan ${todo.esperadas - todo.puestas}`} />

      <Caja titulo="Estudiantes que necesitan apoyo" ancho="medio">
        <Lista notas={ahora} corte={corte} soloRiesgo tope={8} />
      </Caja>
      <Caja titulo="Los que más bajaron" detalle="8 puntos o más frente al periodo anterior" ancho="medio">
        {caidas.length === 0 ? (
          <p className="text-sm text-fg-muted">{previas.length ? 'Nadie bajó 8 puntos o más.' : 'Sin periodo anterior para comparar.'}</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {caidas.slice(0, 8).map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2">
                <span className="mr-auto">{e.nombre} <span className="text-fg-muted">· {e.curso}</span></span>
                <span className="tabular-nums">{coma(e.antes)} → <strong className="text-danger">{coma(e.ahora)}</strong></span>
              </li>
            ))}
          </ul>
        )}
      </Caja>

      <Caja titulo="Cómo se reparten las notas" ancho="medio">
        <Niveles notas={ahora} corte={corte} niveles={niveles} />
      </Caja>
      <Caja titulo="Promedio por periodo" detalle={curso ? 'de todos tus cursos' : undefined} ancho="medio">
        <Tendencia serie={serie} corte={corte} />
      </Caja>
      <Ficha />
    </div>
  );
}
