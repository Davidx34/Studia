'use client';

// Consolidado del periodo: la planilla de un curso con todas las asignaturas, los puestos y quienes van reprobando.
import { useEffect, useState } from 'react';
import { calcular, cargarConsolidado, type Consolidado, type Fila } from '@/lib/academico/consolidado';
import { nombreGrupo } from '@/lib/academico/notas';
import { aCsv } from '@/lib/academico/reportes';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] rounded-xl border border-line bg-surface px-3 text-base text-fg';
const VISTAS = [
  { id: 'curso', nombre: 'Consolidado' },
  { id: 'puestos', nombre: 'Puestos' },
  { id: 'reprobacion', nombre: 'Reprobación' },
] as const;
const coma = (n: number | null) => (n === null ? '—' : String(n).replace('.', ','));

export default function ConsolidadoPage() {
  const { institucion } = useColegio();
  const [periodoId, setPeriodoId] = useState(() => (institucion.periodos.find((p) => !p.cerrado) ?? institucion.periodos[0]).id);
  const [datos, setDatos] = useState<{ de: string; valor: Consolidado | null; fallo: string }>({ de: '', valor: null, fallo: '' });
  const [grado, setGrado] = useState<number | null>(null);
  const [grupo, setGrupo] = useState('');
  const [vista, setVista] = useState<(typeof VISTAS)[number]['id']>('curso');
  const periodo = institucion.periodos.find((p) => p.id === periodoId) ?? institucion.periodos[0];

  useEffect(() => {
    let vivo = true;
    cargarConsolidado(institucion.id, periodo.id)
      .then((valor) => vivo && setDatos({ de: periodo.id, valor, fallo: '' }))
      .catch((e: { code?: string }) => vivo && setDatos({ de: periodo.id, valor: null, fallo: e.code === '42501' ? 'El consolidado lo ven rectoría, coordinación y secretaría.' : 'No se pudo calcular. Revisa tu conexión.' }));
    return () => {
      vivo = false;
    };
  }, [institucion.id, periodo.id]);

  const actual = datos.de === periodo.id ? datos : { valor: null, fallo: '' };
  const todos = actual.valor?.estudiantes ?? [];
  const grados = Array.from(new Set(todos.map((e) => e.grado)));
  const elGrado = grado !== null && grados.includes(grado) ? grado : grados[0];
  const grupos = Array.from(new Set(todos.filter((e) => e.grado === elGrado).map((e) => nombreGrupo(e.grado, e.letra))));
  const elGrupo = grupos.includes(grupo) ? grupo : '';
  // Los puestos se calculan sobre lo que se mira: un curso, o todo el grado.
  const filas = calcular(todos.filter((e) => e.grado === elGrado && (!elGrupo || nombreGrupo(e.grado, e.letra) === elGrupo)), institucion.nota_aprobacion);
  const asignaturas = actual.valor?.asignaturas ?? [];
  const mostradas: Fila[] =
    vista === 'puestos'
      ? filas.filter((f) => f.puesto !== null).sort((a, b) => (a.puesto as number) - (b.puesto as number))
      : vista === 'reprobacion'
        ? filas.filter((f) => f.perdidas.length > 0).sort((a, b) => b.perdidas.length - a.perdidas.length)
        : filas;
  const sobrePromocion = filas.filter((f) => f.perdidas.length > 0).length;

  const exportar = () => {
    const cuerpo = mostradas.map((f) => [f.puesto, f.nombre, nombreGrupo(f.grado, f.letra), ...asignaturas.map((a) => f.notas[a] ?? null), f.promedio, f.perdidas.length]);
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob(['﻿' + aCsv([['Puesto', 'Estudiante', 'Curso', ...asignaturas, 'Promedio', 'Perdidas'], ...cuerpo])], { type: 'text/csv;charset=utf-8' }));
    enlace.download = `${vista}-${elGrupo || `${elGrado}`}-periodo-${periodo.numero}.csv`;
    enlace.click();
    URL.revokeObjectURL(enlace.href);
  };

  return (
    <>
      <h1 className="text-2xl font-bold">
        Consolidado · {elGrupo || (elGrado !== undefined ? `${elGrado}.º` : '')} · {periodo.nombre}
        {!periodo.cerrado && <span className="ml-2 text-sm font-normal text-fg-muted">informe intermedio: el periodo sigue abierto</span>}
      </h1>
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <label className="text-sm text-fg-muted">
          <span className="block">Periodo</span>
          <select className={CAMPO} value={periodo.id} onChange={(e) => setPeriodoId(e.target.value)}>
            {institucion.periodos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
                {p.cerrado ? ' (cerrado)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          <span className="block">Grado</span>
          <select className={CAMPO} value={elGrado ?? ''} onChange={(e) => { setGrado(Number(e.target.value)); setGrupo(''); }}>
            {grados.map((g) => (
              <option key={g} value={g}>
                {g}.º
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          <span className="block">Curso</span>
          <select className={CAMPO} value={elGrupo} onChange={(e) => setGrupo(e.target.value)}>
            <option value="">Todo el grado</option>
            {grupos.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <div role="group" aria-label="Qué ver" className="flex flex-wrap gap-1">
          {VISTAS.map((v) => (
            <button key={v.id} type="button" aria-pressed={vista === v.id} onClick={() => setVista(v.id)} className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold ${vista === v.id ? 'border-cat4 bg-cat4/15 text-cat4' : 'border-line text-fg-muted'}`}>
              {v.nombre}
            </button>
          ))}
        </div>
        <button type="button" disabled={mostradas.length === 0} onClick={exportar} className="ml-auto min-h-[44px] rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50">
          Exportar a Excel
        </button>
        <button type="button" onClick={() => window.print()} className="min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium">
          Imprimir o PDF
        </button>
      </div>

      {actual.fallo && <p role="alert" className="rounded-xl border border-line bg-surface p-4">{actual.fallo}</p>}
      {!actual.fallo && !actual.valor && <p role="status" className="text-fg-muted">Calculando…</p>}
      {actual.valor && (
        <>
          <p className="text-sm text-fg-muted">
            {filas.length} estudiantes · {sobrePromocion} con al menos una asignatura perdida (menos de {institucion.nota_aprobacion})
          </p>
          {actual.valor.parcial && (
            <p role="note" className="rounded-xl border border-cat3 bg-cat3/15 p-3 text-sm">
              Solo ves las materias de tus áreas. El promedio, el puesto y las perdidas se calculan únicamente sobre ellas: no indican el puesto general ni si el estudiante aprueba el año.
            </p>
          )}
          {mostradas.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface p-6 text-center">{vista === 'reprobacion' ? 'Nadie va reprobando.' : 'Todavía no hay notas.'}</p>
          ) : (
            <div className="max-h-[70dvh] overflow-auto rounded-2xl border border-line bg-surface print:max-h-none print:overflow-visible">
              <table className="w-full border-separate border-spacing-0 text-sm">
                <thead className="sticky top-0 bg-surface print:static">
                  <tr>
                    <th scope="col" className="border-b border-line p-2">Puesto</th>
                    <th scope="col" className="sticky left-0 border-b border-line bg-surface p-2 text-left">Estudiante</th>
                    {vista === 'reprobacion' ? (
                      <th scope="col" className="border-b border-line p-2 text-left">Asignaturas perdidas</th>
                    ) : (
                      asignaturas.map((a) => (
                        <th key={a} scope="col" className="border-b border-line p-2 text-xs font-semibold">{a}</th>
                      ))
                    )}
                    <th scope="col" className="border-b border-line p-2">Promedio</th>
                    <th scope="col" className="border-b border-line p-2">Perdidas</th>
                  </tr>
                </thead>
                <tbody>
                  {mostradas.map((f) => (
                    <tr key={f.id}>
                      <td className="border-b border-line p-2 text-center tabular-nums">{f.puesto ?? '—'}</td>
                      <th scope="row" className="sticky left-0 border-b border-line bg-surface p-2 text-left font-normal">
                        {f.nombre}
                        {!elGrupo && <span className="ml-2 text-xs text-fg-muted">{nombreGrupo(f.grado, f.letra)}</span>}
                      </th>
                      {vista === 'reprobacion' ? (
                        <td className="border-b border-line p-2 text-n1">{f.perdidas.map((a) => `${a} (${f.notas[a]})`).join(', ')}</td>
                      ) : (
                        asignaturas.map((a) => (
                          <td key={a} className={`border-b border-line p-2 text-center tabular-nums ${f.notas[a] !== undefined && f.notas[a] < institucion.nota_aprobacion ? 'font-semibold text-n1' : ''}`}>
                            {f.notas[a] ?? '—'}
                          </td>
                        ))
                      )}
                      <td className="border-b border-line p-2 text-center font-semibold tabular-nums">{coma(f.promedio)}</td>
                      <td className="border-b border-line p-2 text-center tabular-nums">{f.perdidas.length || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
