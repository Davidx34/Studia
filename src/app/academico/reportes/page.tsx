'use client';

// Reportes graficos del SOI: plantillas, filtros, bloques que se activan o se quitan, detalle al tocar una barra, PDF (impresion) y Excel (CSV).
// El alcance (que cursos y que estudiantes) lo decide la base segun el rol.
import { useEffect, useRef, useState } from 'react';
import { BLOQUES, PLANTILLAS, aplanar, cargarNotasReporte, conclusiones, filtrar, leerPlantillas, pctReprobadas, porEstudiante, promedio, type Bloque, type Nota, type Plantilla } from '@/lib/academico/reporteGrafico';
import { aCsv } from '@/lib/academico/reportes';
import { useColegio } from '../Marco';
import { Barras, Caja, Calor, Indicador, Lista, Niveles, Tabla, Tendencia } from './Bloques';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-fg';
const BOTON = 'min-h-[40px] w-full rounded-xl border border-line-strong px-3 text-sm font-medium hover:bg-surface-2 disabled:opacity-50';
const TODOS_LOS_BLOQUES = Object.keys(BLOQUES) as Bloque[];

interface Carga {
  de: string;
  porPeriodo: { numero: number; notas: Nota[] }[] | null;
  parcial: boolean;
  fallo: string;
}

export default function ReportesPage() {
  const { institucion, niveles, usuario } = useColegio();
  const corteBase = institucion.nota_aprobacion;
  const [periodoId, setPeriodoId] = useState(() => (institucion.periodos.find((p) => !p.cerrado) ?? institucion.periodos[0]).id);
  const [grado, setGrado] = useState<number | null>(null);
  const [asignatura, setAsignatura] = useState('');
  const [corte, setCorte] = useState(corteBase);
  const [elegida, setElegida] = useState<Plantilla>(PLANTILLAS[0]);
  const [bloques, setBloques] = useState<ReadonlySet<Bloque>>(new Set(PLANTILLAS[0].bloques));
  const [propias, setPropias] = useState<Plantilla[]>([]);
  const [nombreNueva, setNombreNueva] = useState('');
  const [carga, setCarga] = useState<Carga>({ de: '', porPeriodo: null, parcial: false, fallo: '' });
  const [detalle, setDetalle] = useState('');
  const dialogo = useRef<HTMLDialogElement>(null);
  const periodo = institucion.periodos.find((p) => p.id === periodoId) ?? institucion.periodos[0];
  const llave = `soi-plantillas-reporte:${institucion.id}:${usuario}`;

  useEffect(() => {
    try {
      setPropias(leerPlantillas(localStorage.getItem(llave)));
    } catch {
      // sin almacenamiento: solo las plantillas de partida
    }
  }, [llave]);

  useEffect(() => {
    let vivo = true;
    const hasta = institucion.periodos.filter((p) => p.numero <= periodo.numero).sort((a, b) => a.numero - b.numero);
    Promise.all(hasta.map(async (p) => ({ numero: p.numero, datos: await cargarNotasReporte(institucion.id, p.id) })))
      .then((r) => vivo && setCarga({ de: periodo.id, porPeriodo: r.map((x) => ({ numero: x.numero, notas: aplanar(x.datos.estudiantes) })), parcial: !!r[r.length - 1]?.datos.parcial, fallo: '' }))
      .catch((e: { code?: string }) => vivo && setCarga({ de: periodo.id, porPeriodo: null, parcial: false, fallo: e.code === '42501' ? 'Tu rol todavía no puede ver estos reportes.' : 'No se pudo calcular el reporte. Revisa tu conexión e intenta de nuevo.' }));
    return () => {
      vivo = false;
    };
  }, [institucion.id, institucion.periodos, periodo.id, periodo.numero]);

  useEffect(() => {
    if (detalle) dialogo.current?.showModal();
  }, [detalle]);

  const actual = carga.de === periodo.id ? carga : null;
  const lista = actual?.porPeriodo ?? null;
  const delPeriodo = lista?.[lista.length - 1]?.notas ?? [];
  const grados = Array.from(new Set(delPeriodo.map((x) => x.grado))).sort((a, b) => a - b);
  const asignaturas = Array.from(new Set(delPeriodo.map((x) => x.asignatura)));
  const elGrado = grado !== null && grados.includes(grado) ? grado : null;
  const laAsignatura = asignaturas.includes(asignatura) ? asignatura : '';
  const notas = filtrar(delPeriodo, elGrado, laAsignatura);
  const serie = (lista ?? []).map((p) => ({ etiqueta: `Periodo ${p.numero}`, notas: filtrar(p.notas, elGrado, laAsignatura) }));
  const anterior = serie.length > 1 && serie[serie.length - 2].notas.length ? serie[serie.length - 2].notas : null;
  // Con un grado elegido se comparan sus cursos; con todos, los grados.
  const comparar = (x: Nota) => (elGrado === null ? `${x.grado}.º` : x.curso);
  const estudiantes = porEstudiante(notas, corte);
  const antes = anterior ? porEstudiante(anterior, corte) : null;
  const enRiesgo = (l: { perdidas: number }[]) => l.filter((e) => e.perdidas > 0).length;
  const alcance = [elGrado === null ? 'Todos los grados' : `Grado ${elGrado}.º`, laAsignatura || 'Todas las asignaturas', periodo.nombre].join(' · ');
  const hay = (b: Bloque) => bloques.has(b);

  const usar = (p: Plantilla) => {
    setElegida(p);
    setBloques(new Set(p.bloques));
  };
  const recordar = (quedan: Plantilla[]) => {
    setPropias(quedan);
    try {
      localStorage.setItem(llave, JSON.stringify(quedan));
    } catch {
      // queda solo mientras la pagina este abierta
    }
  };
  const guardar = () => {
    const nombre = nombreNueva.trim().slice(0, 40);
    if (!nombre || bloques.size === 0 || PLANTILLAS.some((p) => p.nombre === nombre)) return;
    const nueva: Plantilla = { nombre, detalle: 'Mi plantilla', bloques: TODOS_LOS_BLOQUES.filter(hay) };
    recordar([...propias.filter((p) => p.nombre !== nombre), nueva]);
    setElegida(nueva);
    setNombreNueva('');
  };
  const exportar = () => {
    const filas = estudiantes.map((e) => [e.nombre, e.curso, e.promedio, e.perdidas]);
    const enlace = document.createElement('a');
    // La marca inicial hace que Excel reconozca las tildes.
    enlace.href = URL.createObjectURL(new Blob(['﻿' + aCsv([['Estudiante', 'Curso', 'Promedio', 'Asignaturas por debajo'], ...filas])], { type: 'text/csv;charset=utf-8' }));
    enlace.download = `reporte-periodo-${periodo.numero}.csv`;
    enlace.click();
    URL.revokeObjectURL(enlace.href);
  };

  return (
    <>
      <div aria-label="Plantillas" role="group" className="flex gap-2 overflow-x-auto p-1 print:hidden">
        {[...PLANTILLAS, ...propias].map((p) => (
          <button key={p.nombre} type="button" aria-pressed={p.nombre === elegida.nombre} onClick={() => usar(p)} className={`w-44 shrink-0 rounded-2xl border bg-surface p-3 text-left ${p.nombre === elegida.nombre ? 'border-primary ring-2 ring-primary' : 'border-line hover:bg-surface-2'}`}>
            <span aria-hidden="true" className="flex h-9 items-end gap-1 rounded bg-surface-2 px-2">
              {p.bloques.slice(0, 7).map((b, i) => (
                <span key={b} className="flex-1 rounded-t bg-primary/70" style={{ height: `${35 + ((i * 37 + p.nombre.length * 11) % 60)}%` }} />
              ))}
            </span>
            <span className="mt-2 block truncate text-sm font-semibold">{p.nombre}</span>
            <span className="block truncate text-xs text-fg-muted">{p.detalle}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[15rem_1fr] print:block">
        <aside aria-label="Opciones del reporte" className="space-y-3 self-start rounded-2xl border border-line bg-surface p-3 print:hidden">
          <label className="block text-xs text-fg-muted">
            Periodo
            <select className={CAMPO} value={periodo.id} onChange={(e) => setPeriodoId(e.target.value)}>
              {institucion.periodos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                  {p.cerrado ? ' (cerrado)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-fg-muted">
            Grado
            <select className={CAMPO} value={elGrado ?? ''} onChange={(e) => setGrado(e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">Todos</option>
              {grados.map((g) => (
                <option key={g} value={g}>
                  {g}.º
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-fg-muted">
            Asignatura
            <select className={CAMPO} value={laAsignatura} onChange={(e) => setAsignatura(e.target.value)}>
              <option value="">Todas</option>
              {asignaturas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-fg-muted">
            Nota para aprobar: <b className="text-fg">{corte}</b>
            {corte !== corteBase && ` (la del colegio es ${corteBase})`}
            <input type="range" className="w-full" min={Math.max(institucion.escala_min, corteBase - 15)} max={Math.min(institucion.escala_max, corteBase + 20)} value={corte} onChange={(e) => setCorte(Number(e.target.value))} />
          </label>
          <fieldset>
            <legend className="mb-1 text-xs text-fg-muted">Qué incluye</legend>
            {TODOS_LOS_BLOQUES.map((b) => (
              <label key={b} className="flex min-h-[28px] items-center gap-2 text-sm">
                <input type="checkbox" checked={hay(b)} onChange={(e) => setBloques(new Set(TODOS_LOS_BLOQUES.filter((x) => (x === b ? e.target.checked : hay(x)))))} />
                {BLOQUES[b]}
              </label>
            ))}
          </fieldset>
          <button type="button" onClick={() => window.print()} className="min-h-[40px] w-full rounded-xl bg-primary px-3 text-sm font-semibold text-on-primary">
            Imprimir o guardar PDF
          </button>
          <button type="button" onClick={exportar} disabled={estudiantes.length === 0} className={BOTON}>
            Descargar para Excel
          </button>
          <div className="space-y-1 border-t border-line pt-3">
            <label className="block text-xs text-fg-muted">
              Guardar como mi plantilla (en este equipo)
              <input className={CAMPO} value={nombreNueva} maxLength={40} placeholder="Nombre" onChange={(e) => setNombreNueva(e.target.value)} />
            </label>
            <button type="button" onClick={guardar} disabled={!nombreNueva.trim()} className={BOTON}>
              Guardar
            </button>
            {propias.some((p) => p.nombre === elegida.nombre) && (
              <button
                type="button"
                onClick={() => {
                  recordar(propias.filter((p) => p.nombre !== elegida.nombre));
                  usar(PLANTILLAS[0]);
                }}
                className="text-xs text-danger underline underline-offset-2"
              >
                Borrar «{elegida.nombre}»
              </button>
            )}
          </div>
        </aside>

        <article className="min-w-0 space-y-3 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
          <header className="flex items-center gap-3 border-b-4 border-primary pb-3">
            {institucion.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={institucion.logo_url} alt={`Escudo de ${institucion.nombre}`} className="h-12 w-12 object-contain" />
            ) : (
              <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-xl font-bold text-on-primary">
                {institucion.nombre.charAt(0)}
              </span>
            )}
            <div>
              <h1 className="text-xl font-bold">{elegida.nombre}</h1>
              <p className="text-sm text-fg-muted">
                {institucion.nombre} · {institucion.anio} · {alcance} · aprueba con {corte}
                {!periodo.cerrado && ' · informe intermedio: el periodo sigue abierto'}
              </p>
            </div>
          </header>

          {actual?.fallo && <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">{actual.fallo}</p>}
          {!actual && <p role="status" className="text-fg-muted">Calculando…</p>}
          {lista && actual?.parcial && <p className="text-sm text-fg-muted">Incluye solo las asignaturas y los cursos a tu cargo.</p>}
          {lista && notas.length === 0 && <p className="rounded-xl border border-line bg-surface p-6 text-center">No hay notas con estos filtros.</p>}

          {lista && notas.length > 0 && (
            <div className="grid gap-3 lg:grid-cols-12 print:block print:space-y-3">
              {hay('ideas') && (
                <section className="break-inside-avoid rounded-2xl bg-primary/10 p-4 lg:col-span-12">
                  <h2 className="mb-1 text-sm font-semibold">Lo más importante</h2>
                  <ul className="list-disc space-y-0.5 pl-5 text-sm">
                    {conclusiones(notas, anterior, corte, comparar).map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </section>
              )}
              {hay('cifras') && (
                <>
                  <Indicador titulo="Promedio" valor={promedio(notas)} antes={anterior && promedio(anterior)} subirEsBueno detalle="Sin periodo anterior" />
                  <Indicador titulo="Definitivas por debajo" valor={pctReprobadas(notas, corte)} antes={anterior && pctReprobadas(anterior, corte)} sufijo=" %" detalle="Sin periodo anterior" />
                  <Indicador titulo="Estudiantes en riesgo" valor={enRiesgo(estudiantes)} antes={antes && enRiesgo(antes)} detalle={`de ${estudiantes.length}`} />
                  <Indicador titulo="Sin nada por debajo" valor={estudiantes.length - enRiesgo(estudiantes)} antes={antes && antes.length - enRiesgo(antes)} subirEsBueno detalle={`de ${estudiantes.length}`} />
                </>
              )}
              {hay('barras') && (
                <Caja titulo={elGrado === null ? 'Promedio por grado' : 'Promedio por curso'} ancho={hay('tendencia') ? 'medio' : 'completo'}>
                  <Barras notas={notas} por={comparar} corte={corte} maximo={institucion.escala_max} abrir={setDetalle} />
                </Caja>
              )}
              {hay('tendencia') && (
                <Caja titulo="Tendencia" detalle="promedio por periodo" ancho={hay('barras') ? 'medio' : 'completo'}>
                  <Tendencia serie={serie.map((s) => ({ etiqueta: s.etiqueta, v: promedio(s.notas) }))} />
                </Caja>
              )}
              {hay('niveles') && (
                <Caja titulo="Niveles de desempeño por asignatura">
                  <Niveles notas={notas} corte={corte} niveles={niveles} />
                </Caja>
              )}
              {hay('calor') && (
                <Caja titulo={`Mapa de calor: ${elGrado === null ? 'grado' : 'curso'} y asignatura`} detalle={`en rojo, promedio por debajo de ${corte}`}>
                  <Calor notas={notas} por={comparar} corte={corte} maximo={institucion.escala_max} />
                </Caja>
              )}
              {hay('tabla') && (
                <Caja titulo="Tabla comparativa">
                  <Tabla notas={notas} corte={corte} />
                </Caja>
              )}
              {hay('riesgo') && (
                <Caja titulo="Estudiantes en riesgo" detalle="toca un título para ordenar">
                  <Lista notas={notas} corte={corte} soloRiesgo tope={10} />
                </Caja>
              )}
              {hay('firmas') && (
                <div className="flex break-inside-avoid flex-wrap gap-8 pt-12 lg:col-span-12">
                  {['Coordinación académica', 'Director(a) de grupo', 'Acudiente'].map((f) => (
                    <p key={f} className="min-w-[10rem] flex-1 border-t border-fg pt-1 text-xs">
                      {f}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </article>
      </div>

      <dialog ref={dialogo} onClose={() => setDetalle('')} aria-label={`Estudiantes de ${detalle}`} className="m-auto w-[min(40rem,94vw)] rounded-2xl border border-line bg-surface p-5 text-fg backdrop:bg-black/60">
        {detalle && (
          <>
            <h2 className="mb-2 text-lg font-semibold">{detalle}: de menor a mayor</h2>
            <div className="max-h-[60vh] overflow-auto">
              <Lista notas={notas.filter((x) => comparar(x) === detalle)} corte={corte} />
            </div>
            <button type="button" onClick={() => dialogo.current?.close()} className={`${BOTON} mt-3`}>
              Cerrar
            </button>
          </>
        )}
      </dialog>
    </>
  );
}
