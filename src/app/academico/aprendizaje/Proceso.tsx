'use client';

// El proceso detras de la nota: que domina cada quien, como lo aprende, donde no coincide con la planilla y que hacer.
import { useEffect, useRef, useState } from 'react';
import { acciones, cargarProceso, DOMINA, leerEstudiante, MINIMO_TOTAL, NOMBRE_CRUCE, PERFILES, reflexiones, resumirTemas, SEMANAS, type Cruce, type DatosProceso, type Lectura, type Perfil, type ResumenTema } from '@/lib/academico/proceso';
import { cargarPlanilla } from '@/lib/academico/datos';
import { definitiva } from '@/lib/academico/notas';
import { Caja, Indicador } from '../reportes/Bloques';
import { AMBAR, AZUL, Columnas, Dona, GRIS, ROJO, VERDE } from '../reportes/Graficos';
import { Ficha, tip } from '../reportes/Interactivo';
import { useColegio } from '../Marco';

export const COLOR_PERFIL: Record<Perfil, string> = { solido: VERDE, persevera: 'rgb(var(--c-v7))', avanza: AZUL, se_atasca: ROJO, poco_constante: AMBAR, sin_evidencia: GRIS };
const COLOR_CRUCE: Record<Cruce, string> = { coincide: VERDE, nota_sin_dominio: AMBAR, dominio_sin_nota: AZUL, ambos_bajos: ROJO, sin_evidencia: GRIS };
const num = (v: number | null, sufijo = ' %') => (v === null ? '—' : `${v}${sufijo}`);
const fondo = (v: number, corte: number) => `rgb(var(--c-d${v < corte ? 1 : v < DOMINA ? 2 : 4}) / ${v < corte ? 0.38 : 0.3})`;
const media = (v: (number | null)[]) => {
  const l = v.filter((x): x is number => x !== null);
  return l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null;
};

export function Proceso({ asignacion, periodo }: { asignacion: string; periodo: string }) {
  const { institucion } = useColegio();
  const corte = institucion.nota_aprobacion;
  const [carga, setCarga] = useState<{ datos: DatosProceso; notas: Map<string, number | null> } | null>(null);
  const [fallo, setFallo] = useState('');
  const [elegido, setElegido] = useState<string | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let vivo = true;
    Promise.all([cargarProceso(asignacion), cargarPlanilla(asignacion, periodo)])
      .then(([datos, planilla]) => {
        if (!vivo) return;
        const valores = new Map(planilla.notas.map(([a, e, v]) => [`${a}|${e}`, v]));
        const notas = new Map(planilla.estudiantes.map((e) => [e.id, definitiva(institucion.componentes, planilla.actividades, (a) => valores.get(`${a}|${e.id}`) ?? null).valor]));
        setCarga({ datos, notas });
      })
      .catch((e: { code?: string }) => vivo && setFallo(e.code === 'PGRST202' ? 'El análisis necesita una actualización de la base de datos que aún no está instalada.' : 'No se pudo cargar el análisis.'));
    return () => {
      vivo = false;
    };
  }, [asignacion, periodo, institucion.componentes]);

  useEffect(() => {
    if (elegido) dialogo.current?.showModal();
  }, [elegido]);

  if (!carga) return <p role={fallo ? 'alert' : 'status'} className="text-fg-muted">{fallo || 'Analizando la práctica del curso…'}</p>;
  const { datos } = carga;
  const lecturas = datos.estudiantes.map((e) => leerEstudiante(e, carga.notas.get(e.id) ?? null, corte));
  const conDatos = lecturas.filter((l) => l.dominio !== null);
  if (!conDatos.length) {
    return (
      <p className="rounded-xl border border-line bg-surface p-6 text-center">
        Todavía no hay práctica suficiente en la app para analizar este curso (se necesitan al menos {MINIMO_TOTAL} preguntas respondidas por estudiante). Vincula la clase y las cuentas en la otra pestaña.
      </p>
    );
  }
  const temas = resumirTemas(datos, corte);
  const hacer = acciones(lecturas, temas, datos.preguntas, corte);
  const pensar = reflexiones(lecturas, temas);
  const uno = lecturas.find((l) => l.id === elegido) ?? null;
  const desalineados = lecturas.filter((l) => l.cruce === 'nota_sin_dominio' || l.cruce === 'dominio_sin_nota').length;

  return (
    <div className="grid gap-3 lg:grid-cols-12">
      <Indicador titulo="Acertaban al primer intento" tono={AMBAR} valor={media(conDatos.map((l) => l.inicial))} sufijo=" %" detalle="Lo que ya sabían al empezar" />
      <Indicador titulo="Aciertan ahora" tono={VERDE} valor={media(conDatos.map((l) => l.dominio))} sufijo=" %" detalle="Último intento de cada pregunta" />
      <Indicador titulo="Con práctica suficiente" valor={conDatos.length} detalle={`de ${lecturas.length} estudiantes`} />
      <Indicador titulo="Nota y dominio no coinciden" tono={ROJO} valor={desalineados} detalle="Conviene mirarlos de cerca" />

      <Caja titulo="Qué hacer esta semana" detalle="con la evidencia que lo respalda">
        {hacer.length === 0 ? (
          <p className="text-sm text-fg-muted">No hay alertas con los datos actuales.</p>
        ) : (
          <ol className="grid gap-2 md:grid-cols-2">
            {hacer.map((a, i) => (
              <li key={a.titulo} className="rounded-xl border border-line p-3">
                <p className="font-semibold">
                  <span aria-hidden="true" className="mr-2 inline-grid h-6 w-6 place-items-center rounded-full bg-primary text-xs text-on-primary">{i + 1}</span>
                  {a.titulo}
                </p>
                <p className="mt-1 text-sm text-fg-muted">{a.evidencia}</p>
                <p className="mt-1 text-sm">{a.hacer}</p>
                {a.quienes.length > 0 && (
                  <details className="mt-1 text-sm">
                    <summary className="cursor-pointer text-primary-text">Ver quiénes ({a.quienes.length})</summary>
                    <p className="text-fg-muted">{a.quienes.join(' · ')}</p>
                  </details>
                )}
              </li>
            ))}
          </ol>
        )}
      </Caja>

      <Caja titulo="Cómo está aprendiendo el curso" ancho="medio">
        <Dona
          pie="estudiantes"
          partes={(Object.keys(PERFILES) as Perfil[]).map((p) => ({ nombre: PERFILES[p].nombre, color: COLOR_PERFIL[p], valor: lecturas.filter((l) => l.perfil === p).length }))}
        />
        <ul className="mt-3 space-y-0.5 text-xs text-fg-muted">
          {(Object.keys(PERFILES) as Perfil[]).filter((p) => lecturas.some((l) => l.perfil === p)).map((p) => (
            <li key={p}>
              <b className="text-fg">{PERFILES[p].nombre}:</b> {PERFILES[p].lectura}
            </li>
          ))}
        </ul>
      </Caja>

      <Caja titulo="Nota frente a dominio" detalle="cada punto es un estudiante" ancho="medio">
        <Cruzado lecturas={conDatos} corte={corte} minima={institucion.escala_min} maxima={institucion.escala_max} elegir={setElegido} />
      </Caja>

      <Caja titulo="De dónde partieron y dónde están, por tema" detalle="del más flojo al más firme">
        <Temas temas={temas} corte={corte} />
      </Caja>

      <Caja titulo="Mapa de dominio" detalle="toca un nombre para ver su proceso">
        <Mapa lecturas={lecturas} temas={temas} corte={corte} elegir={setElegido} />
      </Caja>

      {datos.preguntas.length > 0 && (
        <Caja titulo="Preguntas que más confunden" ancho="medio">
          <ul className="space-y-2">
            {datos.preguntas.map((p, i) => (
              <li key={i} data-tip={tip(datos.temas[p.tema]?.nombre ?? p.tema, `${p.fallaron} de ${p.respondieron} fallaron al empezar`, `${p.siguen} siguen fallando`)} className="rounded-xl border border-line p-2 text-sm">
                <p>{p.texto}</p>
                <p className="mt-1 flex h-2 overflow-hidden rounded bg-surface-2" aria-hidden="true">
                  <span style={{ width: `${(100 * p.siguen) / p.respondieron}%`, background: ROJO }} />
                  <span style={{ width: `${(100 * Math.max(0, p.fallaron - p.siguen)) / p.respondieron}%`, background: AMBAR }} />
                </p>
                <p className="text-xs text-fg-muted">
                  {p.fallaron} de {p.respondieron} fallaron al empezar; {p.siguen} siguen.{p.error ? ` Error más común: «${p.error}».` : ''}
                </p>
              </li>
            ))}
          </ul>
        </Caja>
      )}

      <Caja titulo="Constancia del curso" detalle={`respuestas por semana, últimas ${SEMANAS}`} ancho="medio">
        <Columnas
          partes={[{ nombre: 'Respuestas', color: AZUL }]}
          filas={Array.from({ length: SEMANAS }, (_, i) => ({ nombre: i === SEMANAS - 1 ? 'Esta' : `-${SEMANAS - 1 - i}`, valores: [lecturas.reduce((s, l) => s + l.actividad[i], 0)] }))}
        />
        {pensar.length > 0 && (
          <div className="mt-4 rounded-xl bg-primary/10 p-3">
            <h3 className="text-sm font-semibold">Para pensar la enseñanza</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
              {pensar.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}
      </Caja>

      <p className="text-xs text-fg-muted lg:col-span-12">
        Sale solo de la práctica en Stud.ia: orienta la conversación y no reemplaza tu criterio. Un tema se juzga con 3 preguntas o más, y a un estudiante con {MINIMO_TOTAL} o más.
      </p>

      <dialog ref={dialogo} onClose={() => setElegido(null)} aria-label={uno ? `Proceso de ${uno.nombre}` : 'Proceso'} className="m-auto max-h-[90dvh] w-[min(40rem,95vw)] overflow-auto rounded-2xl border border-line bg-surface p-5 text-fg backdrop:bg-black/60">
        {uno && <Uno l={uno} temas={temas} corte={corte} />}
        <button type="button" onClick={() => dialogo.current?.close()} className="mt-4 min-h-[40px] w-full rounded-xl border border-line-strong text-sm font-medium">Cerrar</button>
      </dialog>
      <Ficha />
    </div>
  );
}

/** Dispersion: dominio a lo ancho, nota a lo alto. Las lineas marcan la nota para aprobar. */
function Cruzado({ lecturas, corte, minima, maxima, elegir }: { lecturas: Lectura[]; corte: number; minima: number; maxima: number; elegir: (id: string) => void }) {
  const con = lecturas.filter((l) => l.nota !== null);
  if (!con.length) return <p className="text-sm text-fg-muted">Este periodo todavía no tiene notas en la planilla.</p>;
  const x = (v: number) => 30 + (v / 100) * 270;
  const y = (v: number) => 200 - ((v - minima) / (maxima - minima || 1)) * 190;
  return (
    <>
      <svg viewBox="0 0 310 226" width="100%" role="group" aria-label="Nota frente a dominio">
        <rect x="30" y="10" width={x(corte) - 30} height={y(corte) - 10} fill={AMBAR} opacity="0.1" />
        <rect x={x(corte)} y={y(corte)} width={300 - x(corte)} height={200 - y(corte)} fill={AZUL} opacity="0.1" />
        <rect x="30" y={y(corte)} width={x(corte) - 30} height={200 - y(corte)} fill={ROJO} opacity="0.1" />
        <rect x={x(corte)} y="10" width={300 - x(corte)} height={y(corte) - 10} fill={VERDE} opacity="0.1" />
        <line x1={x(corte)} x2={x(corte)} y1="10" y2="200" className="stroke-fg-muted" strokeDasharray="4 3" />
        <line x1="30" x2="300" y1={y(corte)} y2={y(corte)} className="stroke-fg-muted" strokeDasharray="4 3" />
        {[0, 50, 100].map((v) => (
          <text key={v} x={x(v)} y="212" textAnchor="middle" className="fill-fg-muted" style={{ fontSize: 9 }}>{v}</text>
        ))}
        <text x="165" y="224" textAnchor="middle" className="fill-fg-muted" style={{ fontSize: 9 }}>Dominio en la práctica (%)</text>
        <text x="10" y="105" textAnchor="middle" transform="rotate(-90 10 105)" className="fill-fg-muted" style={{ fontSize: 9 }}>Nota</text>
        {con.map((l) => (
          <circle
            key={l.id}
            role="button"
            tabIndex={0}
            aria-label={`${l.nombre}: nota ${l.nota}, dominio ${l.dominio} %`}
            data-tip={tip(l.nombre, `Nota: ${l.nota}`, `Dominio: ${l.dominio} %`, NOMBRE_CRUCE[l.cruce])}
            onClick={() => elegir(l.id)}
            onKeyDown={(e) => e.key === 'Enter' && elegir(l.id)}
            cx={x(l.dominio as number)}
            cy={y(l.nota as number)}
            r="4.5"
            fill={COLOR_CRUCE[l.cruce]}
            className="cursor-pointer stroke-surface hover:stroke-fg"
            strokeWidth="1.5"
          />
        ))}
      </svg>
      <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-fg-muted">
        {(Object.keys(NOMBRE_CRUCE) as Cruce[]).filter((c) => con.some((l) => l.cruce === c)).map((c) => (
          <span key={c} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR_CRUCE[c] }} />
            {NOMBRE_CRUCE[c]} ({con.filter((l) => l.cruce === c).length})
          </span>
        ))}
      </p>
    </>
  );
}

/** Una linea por tema: el punto hueco es el primer intento y el relleno, el ultimo. */
export function Temas({ temas, corte }: { temas: ResumenTema[]; corte: number }) {
  const [todos, setTodos] = useState(false);
  return (
    <>
      <ul className="space-y-1">
        {(todos ? temas : temas.slice(0, 10)).map((t) => (
          <li key={t.tema} data-tip={tip(t.nombre, `Primer intento: ${t.inicial} %`, `Ahora: ${t.dominio} %`, `Por reforzar: ${t.porReforzar.length} de ${t.conEvidencia}`, ...(t.modulo ? [t.modulo] : []))} className="grid grid-cols-[minmax(6rem,14rem)_1fr_6rem] items-center gap-2 rounded px-1 text-sm hover:bg-surface-2">
            <span className="truncate">{t.nombre}</span>
            <span aria-hidden="true" className="relative block h-5">
              <span className="absolute inset-x-0 top-1/2 border-t border-line" />
              <span className="absolute inset-y-0 border-l-2 border-dashed border-fg-muted" style={{ left: `${corte}%` }} />
              <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded" style={{ left: `${Math.min(t.inicial, t.dominio)}%`, width: `${Math.abs(t.dominio - t.inicial)}%`, background: t.dominio >= t.inicial ? VERDE : ROJO }} />
              <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-fg-muted bg-surface" style={{ left: `${t.inicial}%` }} />
              <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${t.dominio}%`, background: t.dominio < corte ? ROJO : t.dominio < DOMINA ? AMBAR : VERDE }} />
            </span>
            <span className="text-right text-xs tabular-nums text-fg-muted">
              {t.inicial} → <b className="text-fg">{t.dominio} %</b>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-fg-muted">Punto hueco: primer intento. Punto de color: ahora. Línea punteada: {corte} %.</p>
      {temas.length > 10 && (
        <button type="button" onClick={() => setTodos((v) => !v)} className="mt-1 text-sm text-primary-text underline">
          {todos ? 'Ver menos' : `Ver los ${temas.length} temas`}
        </button>
      )}
    </>
  );
}

function Mapa({ lecturas, temas, corte, elegir }: { lecturas: Lectura[]; temas: ResumenTema[]; corte: number; elegir: (id: string) => void }) {
  const columnas = temas.slice(0, 14);
  return (
    <>
      <div className="max-h-[28rem] overflow-auto">
        <table className="border-separate border-spacing-0.5 text-xs">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 top-0 z-10 bg-surface p-1 text-left">Estudiante</th>
              {columnas.map((t) => (
                <th key={t.tema} scope="col" className="sticky top-0 max-w-[6rem] bg-surface p-1 align-bottom font-medium text-fg-muted">
                  <span className="line-clamp-3">{t.nombre}</span>
                </th>
              ))}
              <th scope="col" className="sticky top-0 bg-surface p-1">Perfil</th>
            </tr>
          </thead>
          <tbody>
            {lecturas.map((l) => (
              <tr key={l.id}>
                <th scope="row" className="sticky left-0 whitespace-nowrap bg-surface p-1 text-left font-normal">
                  <button type="button" onClick={() => elegir(l.id)} className="text-primary-text underline-offset-2 hover:underline">{l.nombre}</button>
                </th>
                {columnas.map((t) => {
                  const v = l.porTema[t.tema] ?? null;
                  return (
                    <td key={t.tema} data-tip={v === null ? undefined : tip(l.nombre, `${t.nombre}: ${v} %`)} className={`min-w-[3rem] rounded p-1 text-center tabular-nums ${v === null ? 'bg-surface-2 text-fg-muted' : ''}`} style={v === null ? undefined : { background: fondo(v, corte) }}>
                      {v ?? '·'}
                    </td>
                  );
                })}
                <td className="whitespace-nowrap p-1">
                  <span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: COLOR_PERFIL[l.perfil] }} />
                  {PERFILES[l.perfil].nombre}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-fg-muted">
        Rojo: por debajo de {corte} %. Ámbar: en camino. Verde: {DOMINA} % o más. Punto: sin evidencia.{temas.length > columnas.length ? ` Se muestran los ${columnas.length} temas más flojos.` : ''}
      </p>
    </>
  );
}

function Uno({ l, temas, corte }: { l: Lectura; temas: ResumenTema[]; corte: number }) {
  const suyos = temas.flatMap((t) => (l.porTema[t.tema] === null || l.porTema[t.tema] === undefined ? [] : [{ nombre: t.nombre, v: l.porTema[t.tema] as number }])).sort((a, b) => a.v - b.v);
  const flojos = suyos.filter((t) => t.v < corte).slice(0, 3);
  const firmes = suyos.filter((t) => t.v >= DOMINA).slice(-3).reverse();
  return (
    <>
      <h2 className="text-lg font-semibold">{l.nombre}</h2>
      <p className="text-sm">
        <span aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLOR_PERFIL[l.perfil] }} />
        <b>{PERFILES[l.perfil].nombre}.</b> {PERFILES[l.perfil].lectura}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        {[
          ['Nota del periodo', num(l.nota, '')],
          ['Al primer intento', num(l.inicial)],
          ['Ahora', num(l.dominio)],
          ['Preguntas distintas', String(l.preguntas)],
          ['Siguen falladas', String(l.repetidos)],
          [`Días de práctica (${SEMANAS} sem.)`, String(l.dias)],
        ].map(([t, v]) => (
          <div key={t} className="rounded-xl border border-line p-2">
            <dt className="text-xs text-fg-muted">{t}</dt>
            <dd className="text-xl font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-sm text-fg-muted">{NOMBRE_CRUCE[l.cruce]}.</p>
      <h3 className="mt-3 text-sm font-semibold">Constancia</h3>
      <Columnas partes={[{ nombre: 'Respuestas', color: AZUL }]} filas={l.actividad.map((n, i) => ({ nombre: i === SEMANAS - 1 ? 'Esta' : `-${SEMANAS - 1 - i}`, valores: [n] }))} />
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {([['Por reforzar', flojos, 'Ningún tema por debajo.'], ['Fortalezas', firmes, 'Todavía ninguno asegurado.']] as const).map(([titulo, lista, vacio]) => (
          <div key={titulo}>
            <h3 className="text-sm font-semibold">{titulo}</h3>
            {lista.length === 0 ? (
              <p className="text-sm text-fg-muted">{vacio}</p>
            ) : (
              <ul className="text-sm">
                {lista.map((t) => (
                  <li key={t.nombre} className="flex justify-between gap-2">
                    <span>{t.nombre}</span>
                    <span className="tabular-nums text-fg-muted">{t.v} %</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
