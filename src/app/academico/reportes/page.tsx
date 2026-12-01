'use client';

// Centro de reportes: el periodo comparado por grado, asignatura o curso, con exportacion a Excel (CSV) e impresion.
import { useState } from 'react';
import { categoria } from '@/lib/academico/colores';
import { nombreGrupo } from '@/lib/academico/notas';
import { aCsv, agrupar, porcentaje, total, type Agregado, type FilaResumen } from '@/lib/academico/reportes';
import { Cifra, Distribucion, Leyenda } from '../Graficas';
import { useColegio } from '../Marco';
import { useResumen } from '../useResumen';

const VISTAS = [
  { id: 'grado', nombre: 'Por grado', columna: 'Grado', por: (f: FilaResumen) => `${f.grado}.º` },
  { id: 'asignatura', nombre: 'Por asignatura', columna: 'Asignatura', por: (f: FilaResumen) => f.asignatura },
  { id: 'curso', nombre: 'Por curso', columna: 'Curso', por: (f: FilaResumen) => nombreGrupo(f.grado, f.letra) },
] as const;

export default function ReportesPage() {
  const { institucion, niveles } = useColegio();
  const [periodoId, setPeriodoId] = useState(() => (institucion.periodos.find((p) => !p.cerrado) ?? institucion.periodos[0]).id);
  const [vistaId, setVistaId] = useState<(typeof VISTAS)[number]['id']>('grado');
  const [grado, setGrado] = useState('todos');
  const periodo = institucion.periodos.find((p) => p.id === periodoId) ?? institucion.periodos[0];
  const { filas, fallo } = useResumen(institucion.id, periodo.id);
  const vista = VISTAS.find((v) => v.id === vistaId) ?? VISTAS[0];

  const grados = Array.from(new Set((filas ?? []).map((f) => f.grado)));
  const filtradas = (filas ?? []).filter((f) => grado === 'todos' || String(f.grado) === grado);
  const grupos = agrupar(filtradas, vista.por);
  const todo = total(filtradas);
  const conPromedio = grupos.filter((g) => g.promedio !== null);

  const exportar = () => {
    const encabezado = [vista.columna, 'Promedio', 'Definitivas', ...niveles.map((n) => n.nombre), 'Notas registradas %'];
    const cuerpo = grupos.map((g: Agregado) => [g.clave, g.promedio, g.con_nota, ...niveles.map((_, i) => g.niveles[i] ?? 0), porcentaje(g.puestas, g.esperadas)]);
    // La marca inicial hace que Excel reconozca las tildes.
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob(['﻿' + aCsv([encabezado, ...cuerpo])], { type: 'text/csv;charset=utf-8' }));
    enlace.download = `reporte-${vista.id}-periodo-${periodo.numero}.csv`;
    enlace.click();
    URL.revokeObjectURL(enlace.href);
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Reportes</h1>

      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <label className="text-sm text-fg-muted">
          <span className="block">Periodo</span>
          <select className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-base text-fg" value={periodo.id} onChange={(e) => setPeriodoId(e.target.value)}>
            {institucion.periodos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          <span className="block">Grado</span>
          <select className="min-h-[44px] rounded-xl border border-line bg-surface px-3 text-base text-fg" value={grado} onChange={(e) => setGrado(e.target.value)}>
            <option value="todos">Todos</option>
            {grados.map((g) => (
              <option key={g} value={String(g)}>
                {g}.º
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label="Comparar" className="flex flex-wrap gap-1">
          {VISTAS.map((v, i) => {
            const t = categoria(i + 1);
            return (
              <button
                key={v.id}
                type="button"
                aria-pressed={v.id === vista.id}
                onClick={() => setVistaId(v.id)}
                className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold ${v.id === vista.id ? `${t.fondo} ${t.texto} ${t.borde}` : 'border-line text-fg-muted hover:bg-surface-2'}`}
              >
                {v.nombre}
              </button>
            );
          })}
        </div>
        <button type="button" disabled={grupos.length === 0} onClick={exportar} className="ml-auto min-h-[44px] rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50">
          Exportar a Excel
        </button>
        <button type="button" onClick={() => window.print()} className="min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2">
          Imprimir
        </button>
      </div>

      {fallo && !filas && <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">No se pudo calcular el reporte. Revisa tu conexión e intenta de nuevo.</p>}
      {!fallo && !filas && <p role="status" className="text-fg-muted">Calculando…</p>}
      {filas && grupos.length === 0 && <p className="rounded-xl border border-line bg-surface p-6 text-center">No hay cursos para mostrar.</p>}

      {filas && grupos.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Cifra titulo="Promedio" valor={todo.promedio === null ? '—' : String(todo.promedio).replace('.', ',')} detalle={`sobre ${todo.con_nota} definitivas`} tono={0} />
            <Cifra titulo="Van perdiendo" valor={`${porcentaje(todo.perdidas, todo.con_nota)} %`} detalle={`${todo.perdidas} definitivas`} tono={3} />
            <Cifra titulo="Notas registradas" valor={`${porcentaje(todo.puestas, todo.esperadas)} %`} detalle={`faltan ${todo.esperadas - todo.puestas}`} tono={1} />
          </div>
          {conPromedio.length === 0 && <p className="text-sm text-fg-muted">Este periodo todavía no tiene notas.</p>}
          <Leyenda niveles={niveles} maximo={institucion.escala_max} />
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-fg-muted">
                  <th scope="col" className="p-3 font-semibold">{vista.columna}</th>
                  <th scope="col" className="min-w-[11rem] p-3 font-semibold">Promedio</th>
                  <th scope="col" className="min-w-[10rem] p-3 font-semibold">Distribución</th>
                  <th scope="col" className="p-3 text-right font-semibold">Perdiendo</th>
                  <th scope="col" className="p-3 text-right font-semibold">Registrado</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map((g) => (
                  <tr key={g.clave} className="border-b border-line last:border-0">
                    <th scope="row" className="p-3 text-left font-medium">{g.clave}</th>
                    <td className="p-3">
                      <span className="flex items-center gap-2">
                        <span className="h-3 flex-1 rounded bg-surface-2">
                          <span className="block h-3 rounded bg-cat1" style={{ width: `${((g.promedio ?? 0) / institucion.escala_max) * 100}%` }} />
                        </span>
                        <span className="w-10 text-right font-semibold tabular-nums">{g.promedio === null ? '—' : String(g.promedio).replace('.', ',')}</span>
                      </span>
                    </td>
                    <td className="p-3">
                      <Distribucion niveles={niveles} cuentas={g.niveles} />
                    </td>
                    <td className="p-3 text-right tabular-nums">{g.con_nota ? `${porcentaje(g.perdidas, g.con_nota)} %` : '—'}</td>
                    <td className="p-3 text-right tabular-nums">{porcentaje(g.puestas, g.esperadas)} %</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-fg-muted">Cada definitiva es de un estudiante en una asignatura. Las del periodo abierto pueden cambiar mientras falten notas.</p>
        </>
      )}
    </>
  );
}
