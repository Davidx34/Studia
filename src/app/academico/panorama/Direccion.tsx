'use client';

// Como esta aprendiendo el colegio: donde acompanar, que revisar y que decidir. Sin cifras por docente.
import { useEffect, useMemo, useState } from 'react';
import { acompanar, agrupar, cargarDireccion, decisiones, leerFilas, resumir, type DatosDireccion } from '@/lib/academico/direccion';
import { DOMINA, MINIMO_TOTAL, PERFILES, SEMANAS, type Perfil } from '@/lib/academico/proceso';
import { Caja, Indicador } from '../reportes/Bloques';
import { AMBAR, AZUL, Apiladas, Columnas, Dona, GRIS, ROJO, VERDE } from '../reportes/Graficos';
import { Ficha, tip } from '../reportes/Interactivo';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const COLOR_PERFIL: Record<Perfil, string> = { solido: VERDE, persevera: 'rgb(var(--c-v7))', avanza: AZUL, se_atasca: ROJO, poco_constante: AMBAR, sin_evidencia: GRIS };
const gradoNombre = (g: number) => (g === 0 ? 'Transición' : `${g}.º`);

export function Direccion() {
  const { institucion } = useColegio();
  const corte = institucion.nota_aprobacion;
  const [periodo, setPeriodo] = useState(() => (institucion.periodos.find((p) => !p.cerrado) ?? institucion.periodos[0])?.id ?? '');
  const [datos, setDatos] = useState<DatosDireccion | null>(null);
  const [fallo, setFallo] = useState('');
  const [grado, setGrado] = useState('');
  const [area, setArea] = useState('');
  const [cuantos, setCuantos] = useState(15);

  useEffect(() => {
    let vivo = true;
    setDatos(null);
    setFallo('');
    cargarDireccion(institucion.id, periodo)
      .then((d) => vivo && setDatos(d))
      .catch((e: { code?: string }) => vivo && setFallo(e.code === '42501' ? 'Este análisis lo ven rectoría y coordinación.' : e.code === 'PGRST202' ? 'El análisis necesita una actualización de la base de datos que aún no está instalada.' : 'No se pudo cargar el análisis.'));
    return () => {
      vivo = false;
    };
  }, [institucion.id, periodo]);

  const todas = useMemo(() => (datos ? leerFilas(datos, corte) : []), [datos, corte]);

  if (!datos) return <p role={fallo ? 'alert' : 'status'} className="rounded-xl border border-line bg-surface p-4">{fallo || 'Analizando la práctica del colegio…'}</p>;

  const grados = Array.from(new Set(datos.cursos.map((c) => c.grado))).sort((a, b) => a - b);
  const areas = Array.from(new Set(datos.cursos.map((c) => c.area))).sort((a, b) => a.localeCompare(b, 'es'));
  const filas = todas.filter((f) => (grado === '' || f.grado === Number(grado)) && (area === '' || f.area === area));
  const temas = datos.temas.filter((t) => (grado === '' || t.grado === Number(grado)) && (area === '' || t.area === area));
  const total = resumir(filas);
  const decidir = decisiones(filas, temas);
  const varios = acompanar(filas);
  const porArea = agrupar(filas, (f) => f.area).map(([nombre, g]) => ({ nombre, ...resumir(g) })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const celdas = new Map(agrupar(filas, (f) => `${f.grado}|${f.area}`).map(([k, g]) => [k, resumir(g)]));

  return (
    <>
      <div className="flex flex-wrap items-end gap-2">
        {(
          [
            ['Periodo (para las notas)', periodo, setPeriodo, institucion.periodos.map((p) => [p.id, p.nombre])],
            ['Grado', grado, setGrado, [['', 'Todos'], ...grados.map((g) => [String(g), gradoNombre(g)])]],
            ['Área', area, setArea, [['', 'Todas'], ...areas.map((a) => [a, a])]],
          ] as [string, string, (v: string) => void, string[][]][]
        ).map(([nombre, valor, poner, opciones]) => (
          <label key={nombre} className="text-sm text-fg-muted">
            {nombre}
            <select className={`${CAMPO} block`} value={valor} onChange={(e) => poner(e.target.value)}>
              {opciones.map(([v, t]) => (
                <option key={v} value={v}>{t}</option>
              ))}
            </select>
          </label>
        ))}
      </div>

      {total.con === 0 ? (
        <p className="rounded-xl border border-line bg-surface p-6 text-center">Todavía no hay práctica suficiente en la app con estos filtros.</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-12">
          <Indicador titulo="Con práctica suficiente" valor={total.participacion} sufijo=" %" detalle={`${total.con} de ${total.filas} estudiante-asignatura`} />
          <Indicador titulo="Aciertan ahora" tono={VERDE} valor={total.dominio} sufijo=" %" detalle={`Al primer intento: ${total.inicial ?? '—'} %`} />
          <Indicador titulo="Nota por encima del dominio" tono={AMBAR} valor={total.inflada} sufijo=" %" detalle="De los casos con nota y práctica" />
          <Indicador titulo="Con dificultad en 2+ materias" tono={ROJO} valor={varios.length} detalle="estudiantes" />

          <Caja titulo="Qué decidir" detalle="con la evidencia que lo respalda">
            {decidir.length === 0 ? (
              <p className="text-sm text-fg-muted">No hay alertas con los datos actuales.</p>
            ) : (
              <ol className="grid gap-2 md:grid-cols-2">
                {decidir.map((d, i) => (
                  <li key={d.titulo} className="rounded-xl border border-line p-3">
                    <p className="font-semibold">
                      <span aria-hidden="true" className="mr-2 inline-grid h-6 w-6 place-items-center rounded-full bg-primary text-xs text-on-primary">{i + 1}</span>
                      {d.titulo}
                    </p>
                    <p className="mt-1 text-sm text-fg-muted">{d.evidencia}</p>
                    <p className="mt-1 text-sm">{d.hacer}</p>
                  </li>
                ))}
              </ol>
            )}
          </Caja>

          <Caja titulo="Dominio por grado y área" detalle="toca una casilla para filtrar">
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0.5 text-xs">
                <thead>
                  <tr>
                    <th scope="col" className="p-1 text-left">Grado</th>
                    {porArea.map((a) => (
                      <th key={a.nombre} scope="col" className="p-1 align-bottom font-medium text-fg-muted">{a.nombre}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grados.filter((g) => grado === '' || g === Number(grado)).map((g) => (
                    <tr key={g}>
                      <th scope="row" className="p-1 text-left font-medium">{gradoNombre(g)}</th>
                      {porArea.map((a) => {
                        const c = celdas.get(`${g}|${a.nombre}`);
                        if (!c || c.dominio === null) return <td key={a.nombre} className="rounded bg-surface-2 p-1 text-center text-fg-muted">·</td>;
                        return (
                          <td key={a.nombre} className="rounded text-center tabular-nums" style={{ background: `rgb(var(--c-d${c.dominio < corte ? 1 : c.dominio < DOMINA ? 2 : 4}) / 0.32)` }}>
                            <button type="button" className="min-h-[2rem] w-full min-w-[3rem] hover:underline" data-tip={tip(`${gradoNombre(g)} · ${a.nombre}`, `Aciertan ahora: ${c.dominio} %`, `Al primer intento: ${c.inicial} %`, `Con práctica: ${c.participacion} %`)} onClick={() => { setGrado(String(g)); setArea(a.nombre); }}>
                              {c.dominio}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-fg-muted">Porcentaje de preguntas que aciertan en el último intento. Rojo: por debajo de {corte} %. Verde: {DOMINA} % o más. Punto: sin práctica suficiente.</p>
          </Caja>

          <Caja titulo="¿La nota refleja el aprendizaje?" detalle="por área, % de casos" ancho="medio">
            <Apiladas
              partes={[{ nombre: 'Nota por encima', color: AMBAR }, { nombre: 'Van parejas', color: VERDE }, { nombre: 'Domina más', color: AZUL }]}
              filas={porArea.filter((a) => a.cruzadas > 0).map((a) => ({ nombre: a.nombre, valores: [a.inflada, Math.max(0, 100 - a.inflada - a.oculta), a.oculta] }))}
            />
          </Caja>

          <Caja titulo="Cómo se está aprendiendo" ancho="medio">
            <Dona
              pie="casos"
              partes={(Object.keys(PERFILES) as Perfil[]).map((p) => ({ nombre: PERFILES[p].nombre, color: COLOR_PERFIL[p], valor: filas.filter((f) => f.perfil === p).length }))}
            />
            <p className="mt-2 text-xs text-fg-muted">Un caso es un estudiante en una asignatura.</p>
          </Caja>

          {temas.length > 0 && (
            <Caja titulo="Temas que más cuestan" detalle="del colegio, por grado" ancho="medio">
              <ul className="divide-y divide-line text-sm">
                {temas.slice(0, 10).map((t) => (
                  <li key={`${t.grado}|${t.asignatura}|${t.nombre}`} className="flex flex-wrap items-center gap-2 py-1.5" data-tip={tip(t.nombre, `Primer intento: ${t.inicial} %`, `Ahora: ${t.dominio} %`)}>
                    <span className="mr-auto">
                      {t.nombre}
                      <span className="block text-xs text-fg-muted">{gradoNombre(t.grado)} · {t.asignatura}</span>
                    </span>
                    <span className="text-xs text-fg-muted">{t.bajo} de {t.estudiantes} por debajo</span>
                    <b className="min-w-[3rem] text-right tabular-nums">{t.dominio} %</b>
                  </li>
                ))}
              </ul>
            </Caja>
          )}

          <Caja titulo="Constancia del colegio" detalle={`estudiantes que practicaron, últimas ${SEMANAS} semanas`} ancho="medio">
            <Columnas
              partes={[{ nombre: 'Estudiantes', color: AZUL }]}
              filas={Array.from({ length: SEMANAS }, (_, i) => ({ nombre: i === SEMANAS - 1 ? 'Esta' : `-${SEMANAS - 1 - i}`, valores: [datos.semanas[String(SEMANAS - 1 - i)]?.[1] ?? 0] }))}
            />
            <p className="mt-2 text-xs text-fg-muted">Esta gráfica no cambia con los filtros de grado y área.</p>
          </Caja>

          {varios.length > 0 && (
            <Caja titulo="A quién acompañar" detalle={`${varios.length} con dificultad en dos o más asignaturas`}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-fg-muted">
                      <th scope="col">Estudiante</th>
                      <th scope="col">Curso</th>
                      <th scope="col">Asignaturas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {varios.slice(0, cuantos).map((v) => (
                      <tr key={`${v.curso}|${v.nombre}`} className="border-t border-line">
                        <th scope="row" className="py-1 pr-2 text-left font-normal">{v.nombre}</th>
                        <td className="whitespace-nowrap pr-2">{v.curso}</td>
                        <td>{v.materias.join(' · ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {varios.length > cuantos && (
                <button type="button" onClick={() => setCuantos(varios.length)} className="mt-2 text-sm text-primary-text underline">
                  Ver los {varios.length}
                </button>
              )}
            </Caja>
          )}

          <p className="text-xs text-fg-muted lg:col-span-12">
            Sale solo de la práctica en Stud.ia y de las notas de la planilla. Es para decidir dónde acompañar, no para calificar docentes. Se juzga a un estudiante en una asignatura con {MINIMO_TOTAL} preguntas respondidas o más.
          </p>
          <Ficha />
        </div>
      )}
    </>
  );
}
