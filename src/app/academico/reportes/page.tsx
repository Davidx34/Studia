'use client';

// Reportes graficos del SOI: plantillas, filtros, bloques que se activan o se quitan, detalle al tocar una barra, PDF (impresion) y Excel (CSV).
// El alcance (que cursos y que estudiantes) lo decide la base segun el rol.
import { Fragment, useEffect, useRef, useState } from 'react';
import { agruparPor, BLOQUES, FIRMAS, PLANTILLAS, aplanar, cargarNotasReporte, conclusiones, filtrar, leerPlantillas, pctReprobadas, porEstudiante, promedio, type Bloque, type Nota, type Plantilla } from '@/lib/academico/reporteGrafico';
import { aCsv } from '@/lib/academico/reportes';
import { useColegio } from '../Marco';
import { Barras, Caja, Calor, Dispersion, Distribucion, Indicador, Lista, Niveles, Tabla, Tendencia, tonos } from './Bloques';
import { Cambios, Evolucion, Ranking, ROJO, VERDE, AMBAR } from './Graficos';
import { borrarPlantilla, cargarComplementos, cargarDias, cargarExtras, compartirPlantilla, filtrarFilas, matriz, type Complementos, type Extras, type FilaDia, type PlantillaColegio } from '@/lib/academico/reporteCompleto';
import { Actividades, Constancias, Dias } from './Mas';
import { hoyColombia } from '@/lib/academico/asistencia';
import { Ficha, ProveedorExplorar, type Explorar } from './Interactivo';
import { Acumulado, Asistencia, Consolidado, CuadroHonor, Desempeno, Observador, Perdidas, Recuperaciones } from './Detallados';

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
  const [bloques, setBloques] = useState<Bloque[]>(PLANTILLAS[0].bloques);
  const [curso, setCurso] = useState('');
  const [soloPierden, setSoloPierden] = useState(false);
  const [horizontal, setHorizontal] = useState(false);
  const [firmas, setFirmas] = useState(FIRMAS);
  const [nota, setNota] = useState('');
  const [desde, setDesde] = useState(() => hoyColombia(new Date(Date.now() - 90 * 86_400_000)));
  const [hasta, setHasta] = useState(() => hoyColombia());
  const [extra, setExtra] = useState<{ de: string; datos: Complementos | null; fallo: string }>({ de: '', datos: null, fallo: '' });
  const [propias, setPropias] = useState<Plantilla[]>([]);
  const [colegio, setColegio] = useState<Extras | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const [compartir, setCompartir] = useState(false);
  const [aviso, setAviso] = useState('');
  const [dias, setDias] = useState<{ de: string; filas: FilaDia[] | null; fallo: string }>({ de: '', filas: null, fallo: '' });
  const [nombreNueva, setNombreNueva] = useState('');
  const [carga, setCarga] = useState<Carga>({ de: '', porPeriodo: null, parcial: false, fallo: '' });
  const [detalle, setDetalle] = useState<{ titulo: string; notas: readonly Nota[] } | null>(null);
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

  // Asistencia, recuperaciones y observador solo se consultan si el reporte los pide.
  const pideExtra = bloques.some((b) => b === 'asistencia' || b === 'recuperaciones' || b === 'observador' || b === 'certificados');
  const llaveExtra = `${periodo.id}|${desde}|${hasta}`;
  useEffect(() => {
    if (!pideExtra || !desde || !hasta) return;
    let vivo = true;
    cargarComplementos(institucion.id, periodo.id, desde, hasta)
      .then((datos) => vivo && setExtra({ de: llaveExtra, datos, fallo: '' }))
      .catch((e: { code?: string }) => vivo && setExtra({ de: llaveExtra, datos: null, fallo: e.code === 'PGRST202' ? 'Este bloque necesita una actualización de la base de datos que aún no está instalada.' : e.code === '22023' ? 'Revisa las fechas: máximo un año.' : 'No se pudo cargar este bloque.' }));
    return () => {
      vivo = false;
    };
  }, [pideExtra, institucion.id, periodo.id, desde, hasta, llaveExtra]);

  // Areas y plantillas del colegio. Si no cargan, la pagina funciona sin ellas.
  useEffect(() => {
    let vivo = true;
    cargarExtras(institucion.id)
      .then((e) => vivo && setColegio(e))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [institucion.id, vuelta]);

  const pideDias = bloques.includes('dias');
  useEffect(() => {
    if (!pideDias || !desde || !hasta) return;
    let vivo = true;
    cargarDias(institucion.id, periodo.id, desde, hasta)
      .then((filas) => vivo && setDias({ de: llaveExtra, filas, fallo: '' }))
      .catch(() => vivo && setDias({ de: llaveExtra, filas: null, fallo: 'No se pudo cargar la asistencia por día. Revisa las fechas.' }));
    return () => {
      vivo = false;
    };
  }, [pideDias, institucion.id, periodo.id, desde, hasta, llaveExtra]);

  const actual = carga.de === periodo.id ? carga : null;
  const lista = actual?.porPeriodo ?? null;
  const delPeriodo = lista?.[lista.length - 1]?.notas ?? [];
  const grados = Array.from(new Set(delPeriodo.map((x) => x.grado))).sort((a, b) => a - b);
  const asignaturas = Array.from(new Set(delPeriodo.map((x) => x.asignatura)));
  const elGrado = grado !== null && grados.includes(grado) ? grado : null;
  const laAsignatura = asignaturas.includes(asignatura) ? asignatura : '';
  const cursos = Array.from(new Set(filtrar(delPeriodo, elGrado, '').map((x) => x.curso)));
  const elCurso = cursos.includes(curso) ? curso : '';
  const acotar = (l: Nota[]) => filtrar(l, elGrado, laAsignatura).filter((x) => !elCurso || x.curso === elCurso);
  const notas = acotar(delPeriodo);
  const serie = (lista ?? []).map((p) => ({ etiqueta: `Periodo ${p.numero}`, notas: acotar(p.notas) }));
  const porGrado = elGrado === null && !elCurso;
  const anterior = serie.length > 1 && serie[serie.length - 2].notas.length ? serie[serie.length - 2].notas : null;
  // Con un grado elegido se comparan sus cursos; con todos, los grados.
  const comparar = (x: Nota) => (porGrado ? `${x.grado}.º` : x.curso);
  const estudiantes = porEstudiante(notas, corte);
  const antes = anterior ? porEstudiante(anterior, corte) : null;
  const enRiesgo = (l: { perdidas: number }[]) => l.filter((e) => e.perdidas > 0).length;
  const alcance = [elCurso ? `Curso ${elCurso}` : elGrado === null ? 'Todos los grados' : `Grado ${elGrado}.º`, laAsignatura || 'Todas las asignaturas', periodo.nombre].join(' · ');
  const hay = (b: Bloque) => bloques.includes(b);
  const datos = extra.de === llaveExtra ? extra.datos : null;
  const falloExtra = extra.de === llaveExtra ? extra.fallo : '';

  const usar = (p: Plantilla) => {
    setElegida(p);
    setBloques(p.bloques);
    setFirmas(p.firmas ?? FIRMAS);
    setNota(p.nota ?? '');
  };
  const mover = (b: Bloque, paso: -1 | 1) => {
    const i = bloques.indexOf(b);
    const j = i + paso;
    if (i < 0 || j < 0 || j >= bloques.length) return;
    const otro = [...bloques];
    [otro[i], otro[j]] = [otro[j], otro[i]];
    setBloques(otro);
  };
  const recordar = (quedan: Plantilla[]) => {
    setPropias(quedan);
    try {
      localStorage.setItem(llave, JSON.stringify(quedan));
    } catch {
      // queda solo mientras la pagina este abierta
    }
  };
  const alColegio = () => setVuelta((v) => v + 1);
  const guardar = () => {
    const nombre = nombreNueva.trim().slice(0, 40);
    if (!nombre || bloques.length === 0 || PLANTILLAS.some((p) => p.nombre === nombre)) return;
    setAviso('');
    if (compartir && colegio?.puedeCompartir) {
      const compartida: Plantilla = { nombre, detalle: 'Del colegio', bloques, firmas, nota };
      compartirPlantilla(institucion.id, compartida)
        .then(() => {
          setElegida(compartida);
          setNombreNueva('');
          setAviso('Plantilla compartida con el colegio.');
          alColegio();
        })
        .catch((e: Error) => setAviso(e.message === 'de_otra_persona' ? 'Ya hay una plantilla del colegio con ese nombre. Usa otro.' : 'No se pudo compartir la plantilla.'));
      return;
    }
    const nueva: Plantilla = { nombre, detalle: 'Mi plantilla', bloques, firmas, nota };
    recordar([...propias.filter((p) => p.nombre !== nombre), nueva]);
    setElegida(nueva);
    setNombreNueva('');
  };
  const exportar = () => {
    const columnas = Array.from(new Set(notas.map((x) => x.asignatura)));
    const filas = matriz(notas, corte).map((f) => [f.puesto, f.nombre, f.curso, ...columnas.map((c) => f.notas[c] ?? null), f.promedio, f.perdidas]);
    const enlace = document.createElement('a');
    // La marca inicial hace que Excel reconozca las tildes.
    enlace.href = URL.createObjectURL(new Blob(['﻿' + aCsv([['Puesto', 'Estudiante', 'Curso', ...columnas, 'Promedio', 'Asignaturas por debajo'], ...filas])], { type: 'text/csv;charset=utf-8' }));
    enlace.download = `reporte-periodo-${periodo.numero}.csv`;
    enlace.click();
    URL.revokeObjectURL(enlace.href);
  };

  const abrirGrupo = (clave: string) => setDetalle({ titulo: clave, notas: notas.filter((x) => comparar(x) === clave) });
  const explorar: Explorar = {
    estudiantes: (titulo, suyas) => setDetalle({ titulo, notas: suyas }),
    filtrar: (campo, valor) => (campo === 'asignatura' ? setAsignatura(valor) : campo === 'curso' ? setCurso(valor) : setGrado(Number(valor))),
  };
  const filtros = [
    elGrado !== null && { nombre: `Grado ${elGrado}.º`, quitar: () => setGrado(null) },
    elCurso && { nombre: `Curso ${elCurso}`, quitar: () => setCurso('') },
    laAsignatura && { nombre: laAsignatura, quitar: () => setAsignatura('') },
    corte !== corteBase && { nombre: `Aprueba con ${corte}`, quitar: () => setCorte(corteBase) },
  ].filter((f): f is { nombre: string; quitar: () => void } => !!f);

  const tono = tonos(asignaturas, colegio?.areas ?? {});
  const delColegio: PlantillaColegio[] = colegio?.plantillas ?? [];
  const esElegida = (p: Plantilla) => p.nombre === elegida.nombre && p.detalle === elegida.detalle;
  const miaDelColegio = delColegio.find((p) => esElegida(p) && p.puedeBorrar);
  const certifica = institucion.roles.some((r) => r === 'rector' || r === 'coordinador' || r === 'secretaria');
  const firmantes = firmas.split(',').map((f) => f.trim()).filter(Boolean);
  const pendiente = (titulo: string, listo: React.ReactNode, suelto?: boolean) => (
    <Caja titulo={titulo} suelto={suelto}>{falloExtra ? <p role="alert" className="text-sm text-danger">{falloExtra}</p> : !datos ? <p role="status" className="text-sm text-fg-muted">Calculando…</p> : listo}</Caja>
  );
  const pintar = (b: Bloque): React.ReactNode => {
    switch (b) {
      case 'ideas':
        return (
          <section className="break-inside-avoid rounded-2xl bg-primary/10 p-4 lg:col-span-12">
            <h2 className="mb-1 text-sm font-semibold">Lo más importante</h2>
            <ul className="list-disc space-y-0.5 pl-5 text-sm">
              {conclusiones(notas, anterior, corte, comparar).map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </section>
        );
      case 'cifras':
        return (
          <>
            <Indicador titulo="Promedio" serie={serie.map((s) => promedio(s.notas))} valor={promedio(notas)} antes={anterior && promedio(anterior)} subirEsBueno detalle="Sin periodo anterior" />
            <Indicador titulo="Definitivas por debajo" tono={ROJO} serie={serie.map((s) => pctReprobadas(s.notas, corte))} valor={pctReprobadas(notas, corte)} antes={anterior && pctReprobadas(anterior, corte)} sufijo=" %" detalle="Sin periodo anterior" />
            <Indicador titulo="Estudiantes en riesgo" tono={AMBAR} serie={serie.map((s) => enRiesgo(porEstudiante(s.notas, corte)))} valor={enRiesgo(estudiantes)} antes={antes && enRiesgo(antes)} detalle={`de ${estudiantes.length}`} />
            <Indicador titulo="Sin nada por debajo" tono={VERDE} serie={serie.map((s) => porEstudiante(s.notas, corte).filter((e) => e.perdidas === 0).length)} valor={estudiantes.length - enRiesgo(estudiantes)} antes={antes && antes.length - enRiesgo(antes)} subirEsBueno detalle={`de ${estudiantes.length}`} />
          </>
        );
      case 'barras':
        return (
          <Caja titulo={porGrado ? 'Promedio por grado' : 'Promedio por curso'} ancho={hay('tendencia') ? 'medio' : 'completo'}>
            <Barras notas={notas} por={comparar} corte={corte} maximo={institucion.escala_max} abrir={abrirGrupo} niveles={niveles} />
          </Caja>
        );
      case 'tendencia':
        return (
          <Caja titulo="Tendencia" detalle="promedio por periodo" ancho={hay('barras') ? 'medio' : 'completo'}>
            <Tendencia
              corte={corte}
              serie={serie.map((s) => ({ etiqueta: s.etiqueta, v: promedio(s.notas) }))}
              grupos={Array.from(new Set(notas.map(comparar))).sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).map((g) => ({ nombre: g, valores: serie.map((s) => promedio(s.notas.filter((x) => comparar(x) === g))) }))}
            />
          </Caja>
        );
      case 'distribucion':
        return (
          <>
            <Caja titulo="Cómo se reparten las notas">
              <Distribucion notas={notas} corte={corte} maximo={institucion.escala_max} niveles={niveles} />
            </Caja>
            <Caja titulo={`Qué tan parejo va cada ${porGrado ? 'grado' : 'curso'}`} detalle="promedio de cada estudiante">
              <Dispersion notas={notas} por={comparar} corte={corte} maximo={institucion.escala_max} />
            </Caja>
          </>
        );
      case 'ranking': {
        const media = agruparPor(notas, (x) => x.asignatura).map((g) => ({ nombre: g.clave, valor: promedio(g.notas) as number, color: tono(g.clave) }));
        const antesDe = new Map(agruparPor(anterior ?? [], (x) => x.asignatura).map((g) => [g.clave, promedio(g.notas) as number]));
        const cambios = media.filter((m) => antesDe.has(m.nombre)).map((m) => ({ nombre: m.nombre, cambio: Math.round((m.valor - (antesDe.get(m.nombre) as number)) * 10) / 10 }));
        return (
          <>
            <Caja titulo="Ranking de asignaturas" detalle="mismo color, misma área" ancho={cambios.length ? 'medio' : 'completo'}>
              <Ranking filas={media} maximo={institucion.escala_max} corte={corte} elegir={laAsignatura ? undefined : setAsignatura} />
            </Caja>
            {cambios.length > 0 && (
              <Caja titulo="Qué subió y qué bajó" detalle="frente al periodo anterior" ancho="medio">
                <Cambios filas={cambios.sort((a, b) => b.cambio - a.cambio)} />
              </Caja>
            )}
          </>
        );
      }
      case 'evolucion':
        return (
          <Caja titulo="Evolución por asignatura" detalle="promedio de cada periodo">
            <Evolucion corte={corte} filas={Array.from(new Set(notas.map((x) => x.asignatura))).map((a) => ({ nombre: a, color: tono(a), valores: serie.map((s) => promedio(s.notas.filter((x) => x.asignatura === a))) }))} />
          </Caja>
        );
      case 'niveles':
        return (
          <Caja titulo="Niveles de desempeño por asignatura">
            <Niveles notas={notas} corte={corte} niveles={niveles} />
          </Caja>
        );
      case 'calor':
        return (
          <Caja titulo={`Mapa de calor: ${porGrado ? 'grado' : 'curso'} y asignatura`} detalle={`en rojo, promedio por debajo de ${corte}`}>
            <Calor notas={notas} por={comparar} corte={corte} maximo={institucion.escala_max} />
          </Caja>
        );
      case 'tabla':
        return (
          <Caja titulo="Tabla comparativa">
            <Tabla notas={notas} corte={corte} />
          </Caja>
        );
      case 'riesgo':
        return (
          <Caja titulo="Estudiantes en riesgo" detalle={<span className="print:hidden">toca un título para ordenar</span>}>
            <Lista notas={notas} corte={corte} soloRiesgo tope={10} />
          </Caja>
        );
      case 'consolidado':
        return (
          <Caja titulo="Consolidado por estudiante" detalle="puesto dentro de su curso">
            <Consolidado notas={notas} corte={corte} soloPierden={soloPierden} />
          </Caja>
        );
      case 'perdidas':
        return (
          <Caja titulo="Cuántas asignaturas pierden">
            <Perdidas notas={notas} corte={corte} por={comparar} />
          </Caja>
        );
      case 'acumulado':
        return (
          <Caja titulo="Acumulado por periodos">
            <Acumulado serie={serie} corte={corte} />
          </Caja>
        );
      case 'desempeno':
        return (
          <Caja titulo="Cuadro de desempeño por asignatura">
            <Desempeno notas={notas} corte={corte} niveles={niveles} />
          </Caja>
        );
      case 'honor':
        return (
          <Caja titulo="Cuadro de honor" detalle="diez mejores promedios sin asignaturas perdidas">
            <CuadroHonor notas={notas} corte={corte} />
          </Caja>
        );
      case 'asistencia':
        return pendiente('Asistencia', datos && <Asistencia filas={filtrarFilas(datos.asistencia, elGrado, elCurso, laAsignatura)} porCurso={!porGrado} />);
      case 'recuperaciones':
        return pendiente('Recuperaciones', datos && <Recuperaciones filas={filtrarFilas(datos.recuperaciones, elGrado, elCurso, laAsignatura)} corte={corte} />);
      case 'observador':
        return pendiente('Observador', datos && (datos.observador ? <Observador filas={filtrarFilas(datos.observador, elGrado, elCurso, '')} /> : <p className="text-sm text-fg-muted">Tu cargo no ve el observador.</p>));
      case 'areas': {
        if (!colegio || !Object.keys(colegio.areas).length) return <Caja titulo="Resultados por área">{<p className="text-sm text-fg-muted">{colegio ? 'Las asignaturas todavía no tienen área asignada.' : 'No se pudieron cargar las áreas.'}</p>}</Caja>;
        const porArea = notas.map((x) => ({ ...x, asignatura: colegio.areas[x.asignatura] ?? 'Sin área' }));
        return (
          <>
            <Caja titulo={`Promedio por área y ${porGrado ? 'grado' : 'curso'}`} detalle={`en rojo, promedio por debajo de ${corte}`}>
              <Calor notas={porArea} por={comparar} corte={corte} maximo={institucion.escala_max} />
            </Caja>
            <Caja titulo="Desempeño por área" detalle="cuenta cada definitiva de sus asignaturas">
              <Desempeno notas={porArea} corte={corte} niveles={niveles} />
            </Caja>
          </>
        );
      }
      case 'actividades':
        return (
          <Caja titulo="Detalle por actividades" detalle={elCurso && laAsignatura ? `${elCurso} · ${laAsignatura}` : undefined}>
            <Actividades institucion={institucion.id} periodo={periodo.id} curso={elCurso} asignatura={laAsignatura} componentes={institucion.componentes} corte={corte} />
          </Caja>
        );
      case 'dias':
        return (
          <Caja titulo="Asistencia por día">
            {dias.de !== llaveExtra ? (
              <p role="status" className="text-sm text-fg-muted">Calculando…</p>
            ) : dias.filas ? (
              <Dias filas={filtrarFilas(dias.filas, elGrado, elCurso, laAsignatura)} />
            ) : (
              <p role="alert" className="text-sm text-danger">{dias.fallo}</p>
            )}
          </Caja>
        );
      case 'certificados':
        if (!certifica) return <Caja titulo="Constancias de recuperación">{<p className="text-sm text-fg-muted">Las expiden rectoría, coordinación o secretaría.</p>}</Caja>;
        return pendiente('Constancias de recuperación', datos && <Constancias filas={filtrarFilas(datos.recuperaciones, elGrado, elCurso, laAsignatura)} aprobacion={corteBase} colegio={institucion.nombre} periodo={periodo.nombre} anio={institucion.anio} firmas={firmantes} />, true);
      case 'firmas':
        return (
          <div className="flex break-inside-avoid flex-wrap gap-8 pt-12 lg:col-span-12">
            {firmantes.map((f, i) => (
              <p key={`${f}${i}`} className="min-w-[10rem] flex-1 border-t border-fg pt-1 text-xs">
                {f}
              </p>
            ))}
          </div>
        );
    }
  };

  return (
    <>
      <div aria-label="Plantillas" role="group" className="flex gap-2 overflow-x-auto p-1 print:hidden">
        {[...PLANTILLAS, ...delColegio, ...propias].map((p) => (
          <button key={`${p.detalle}:${p.nombre}`} type="button" aria-pressed={esElegida(p)} onClick={() => usar(p)} className={`w-44 shrink-0 rounded-2xl border bg-surface p-3 text-left ${esElegida(p) ? 'border-primary ring-2 ring-primary' : 'border-line hover:bg-surface-2'}`}>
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

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[15rem_minmax(0,1fr)] print:block">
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
            Curso
            <select className={CAMPO} value={elCurso} onChange={(e) => setCurso(e.target.value)}>
              <option value="">Todos</option>
              {cursos.map((c) => (
                <option key={c} value={c}>
                  {c}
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
          {(hay('asistencia') || hay('observador') || hay('dias')) && (
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-1">
              {([['Desde', desde, setDesde], ['Hasta', hasta, setHasta]] as const).map(([t, v, poner]) => (
                <label key={t} className="block text-xs text-fg-muted">
                  {t}
                  <input type="date" className={CAMPO} value={v} onChange={(e) => poner(e.target.value)} />
                </label>
              ))}
            </div>
          )}
          <fieldset>
            <legend className="mb-1 text-xs text-fg-muted">Qué incluye (las flechas cambian el orden)</legend>
            {[...bloques, ...TODOS_LOS_BLOQUES.filter((b) => !hay(b))].map((b) => (
              <div key={b} className="flex min-h-[28px] items-center gap-1">
                <label className="mr-auto flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={hay(b)} onChange={(e) => setBloques(e.target.checked ? [...bloques, b] : bloques.filter((x) => x !== b))} />
                  {BLOQUES[b]}
                </label>
                {hay(b) &&
                  ([-1, 1] as const).map((paso) => (
                    <button key={paso} type="button" onClick={() => mover(b, paso)} aria-label={`${paso < 0 ? 'Subir' : 'Bajar'} ${BLOQUES[b]}`} className="h-7 w-7 shrink-0 rounded border border-line text-xs hover:bg-surface-2">
                      {paso < 0 ? '↑' : '↓'}
                    </button>
                  ))}
              </div>
            ))}
          </fieldset>
          {hay('consolidado') && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={soloPierden} onChange={(e) => setSoloPierden(e.target.checked)} />
              Solo quienes pierden alguna
            </label>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={horizontal} onChange={(e) => setHorizontal(e.target.checked)} />
            Imprimir en horizontal
          </label>
          {hay('firmas') && (
            <label className="block text-xs text-fg-muted">
              Firmas (separadas por comas)
              <input className={CAMPO} value={firmas} maxLength={200} onChange={(e) => setFirmas(e.target.value)} />
            </label>
          )}
          <label className="block text-xs text-fg-muted">
            Nota al pie
            <textarea className={`${CAMPO} py-2`} rows={2} value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} />
          </label>
          <button type="button" onClick={() => window.print()} className="min-h-[40px] w-full rounded-xl bg-primary px-3 text-sm font-semibold text-on-primary">
            Imprimir o guardar PDF
          </button>
          <button type="button" onClick={exportar} disabled={estudiantes.length === 0} className={BOTON}>
            Descargar para Excel
          </button>
          <div className="space-y-1 border-t border-line pt-3">
            <label className="block text-xs text-fg-muted">
              Guardar como plantilla
              <input className={CAMPO} value={nombreNueva} maxLength={40} placeholder="Nombre" onChange={(e) => setNombreNueva(e.target.value)} />
            </label>
            {colegio?.puedeCompartir && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={compartir} onChange={(e) => setCompartir(e.target.checked)} />
                Compartir con todo el colegio
              </label>
            )}
            <p className="text-xs text-fg-muted">{compartir && colegio?.puedeCompartir ? 'La verá todo el personal del colegio.' : 'Queda solo en este equipo.'}</p>
            <button type="button" onClick={guardar} disabled={!nombreNueva.trim()} className={BOTON}>
              Guardar
            </button>
            {aviso && <p role="status" className="text-xs">{aviso}</p>}
            {miaDelColegio && (
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm(`«${miaDelColegio.nombre}» dejará de estar disponible para todo el colegio. ¿Borrarla?`)) return;
                  borrarPlantilla(miaDelColegio.id)
                    .then(() => {
                      usar(PLANTILLAS[0]);
                      alColegio();
                    })
                    .catch(() => setAviso('No se pudo borrar la plantilla.'));
                }}
                className="text-xs text-danger underline underline-offset-2"
              >
                Borrar «{miaDelColegio.nombre}» del colegio
              </button>
            )}
            {propias.some(esElegida) && (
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

          {filtros.length > 0 && (
            <p className="flex flex-wrap items-center gap-2 text-xs print:hidden">
              <span className="text-fg-muted">Filtrando:</span>
              {filtros.map((f) => (
                <button key={f.nombre} type="button" onClick={f.quitar} aria-label={`Quitar filtro ${f.nombre}`} className="min-h-[28px] rounded-full border border-primary bg-primary/10 px-3 font-medium text-primary-text">
                  {f.nombre} ✕
                </button>
              ))}
            </p>
          )}

          {lista && notas.length > 0 && (
            <ProveedorExplorar value={explorar}>
            <div className="grid gap-3 lg:grid-cols-12 print:block print:space-y-3">
              {bloques.map((b) => (
                <Fragment key={b}>{pintar(b)}</Fragment>
              ))}
            </div>
            <Ficha />
            </ProveedorExplorar>
          )}
          {nota && <p className="whitespace-pre-wrap border-t border-line pt-2 text-xs text-fg-muted">{nota}</p>}
          {/* Papel blanco: sin esto, el fondo de la aplicacion puede salir en la hoja. */}
          <style>{`@media print { html, body, .theme-scope { background: #fff !important; } ${horizontal ? '@page { size: landscape; }' : ''} }`}</style>
        </article>
      </div>

      <dialog ref={dialogo} onClose={() => setDetalle(null)} aria-label={`Estudiantes: ${detalle?.titulo ?? ''}`} className="m-auto w-[min(40rem,94vw)] rounded-2xl border border-line bg-surface p-5 text-fg backdrop:bg-black/60">
        {detalle && (
          <>
            <h2 className="mb-2 text-lg font-semibold">{detalle.titulo}: de menor a mayor</h2>
            <div className="max-h-[60vh] overflow-auto">
              <Lista notas={detalle.notas} corte={corte} />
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
