'use client';

// Cruce con la app de aprendizaje: el analisis del proceso del curso y, en la otra pestana, el vinculo y la propuesta de nota.
import { useCallback, useEffect, useState } from 'react';
import { cargarAprendizaje, mensajeAprendizaje, proponerNotas, vincularClase, vincularEstudiante, type Aprendizaje } from '@/lib/academico/aprendizaje';
import { guardarActividad, guardarNotas } from '@/lib/academico/datos';
import { Selectores, useEleccion } from '../Eleccion';
import { useColegio } from '../Marco';
import { Proceso } from './Proceso';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const BOTON = 'min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2';
const PRINCIPAL = 'min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-60';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';

export default function AprendizajePage() {
  const { institucion } = useColegio();
  const eleccion = useEleccion(institucion);
  const { asignacion, periodo } = eleccion;
  const [vista, setVista] = useState<'proceso' | 'vinculo'>('proceso');
  if (!asignacion || !periodo) return <p className="rounded-xl border border-line bg-surface p-6 text-center">Todavía no tienes cursos asignados.</p>;
  return (
    <>
      <h1 className="text-2xl font-bold">Aprendizaje</h1>
      <Selectores eleccion={eleccion} />
      <div role="group" aria-label="Vista" className="flex flex-wrap gap-1">
        {([['proceso', 'Análisis del proceso'], ['vinculo', 'Vínculo y notas']] as const).map(([v, nombre]) => (
          <button key={v} type="button" aria-pressed={v === vista} onClick={() => setVista(v)} className={`min-h-[44px] rounded-xl border px-4 text-sm ${v === vista ? 'border-primary bg-primary/10 font-semibold text-primary-text' : 'border-line text-fg-muted'}`}>
            {nombre}
          </button>
        ))}
      </div>
      {vista === 'proceso' ? (
        <Proceso key={`${asignacion.id}.${periodo.id}`} asignacion={asignacion.id} periodo={periodo.id} />
      ) : (
        <Contenido key={`${asignacion.id}.${periodo.id}`} asignacion={asignacion.id} periodo={periodo.id} periodoCerrado={periodo.cerrado} />
      )}
    </>
  );
}

function Contenido({ asignacion, periodo, periodoCerrado }: { asignacion: string; periodo: string; periodoCerrado: boolean }) {
  const { institucion } = useColegio();
  const [a, setA] = useState<Aprendizaje | null>(null);
  const [aviso, setAviso] = useState('');
  const [elegida, setElegida] = useState('');
  const [correos, setCorreos] = useState<Record<string, string>>({});

  const cargar = useCallback(async () => {
    try {
      setA(await cargarAprendizaje(asignacion));
    } catch {
      setAviso('No se pudo cargar. Revisa tu conexión.');
    }
  }, [asignacion]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!a) return <p role="status" className="text-fg-muted">{aviso || 'Cargando…'}</p>;
  const intentar = async (accion: () => Promise<unknown>, listo: string) => {
    setAviso('Guardando…');
    try {
      await accion();
      await cargar();
      setAviso(listo);
    } catch (e) {
      setAviso(mensajeAprendizaje(e));
    }
  };
  const sinCuenta = a.estudiantes.filter((e) => !e.vinculado);

  return (
    <div className="space-y-4">
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>

      <section className={CAJA}>
        <h2 className="font-bold text-cat1">Clase de aprendizaje de este curso</h2>
        {a.clase ? <p>Vinculada a <strong>{a.clase.nombre}</strong>.</p> : <p className="text-sm text-fg-muted">Este curso todavía no está vinculado a una clase de Stud.ia.</p>}
        {a.puede_vincular ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[14rem] text-sm text-fg-muted">
              Clase
              <select className={CAMPO} value={elegida || a.clase?.id || ''} onChange={(e) => setElegida(e.target.value)}>
                <option value="">Sin clase</option>
                {a.candidatas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className={PRINCIPAL} onClick={() => void intentar(() => vincularClase(asignacion, (elegida || a.clase?.id || '') || null), 'Vínculo guardado.')}>
              Guardar vínculo
            </button>
          </div>
        ) : (
          <p className="text-xs text-fg-muted">Solo el docente de este curso o coordinación pueden cambiar el vínculo.</p>
        )}
      </section>

      {a.clase && sinCuenta.length > 0 && (
        <section className={CAJA}>
          <h2 className="font-bold text-cat2">Estudiantes sin cuenta vinculada ({sinCuenta.length} de {a.estudiantes.length})</h2>
          <p className="text-sm text-fg-muted">Sin cuenta no hay datos del estudiante. Se vincula con el correo de su cuenta de estudiante de Stud.ia (que debe estar inscrita en la clase).</p>
          {a.puede_vincular_cuentas ? (
            <ul className="divide-y divide-line">
              {sinCuenta.slice(0, 30).map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-2 py-1">
                  <span className="mr-auto">{e.nombre}</span>
                  <input aria-label={`Correo de ${e.nombre}`} className={`${CAMPO} w-64`} placeholder="correo de su cuenta" value={correos[e.id] ?? ''} onChange={(ev) => setCorreos({ ...correos, [e.id]: ev.target.value })} />
                  <button type="button" className={BOTON} onClick={() => correos[e.id]?.includes('@') && void intentar(() => vincularEstudiante(e.id, correos[e.id]), 'Cuenta vinculada.')}>
                    Vincular
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-fg-muted">Coordinación o secretaría vinculan las cuentas.</p>
          )}
        </section>
      )}

      {a.clase && <Resumen a={a} />}
      {a.clase && a.modulos.length > 0 && (
        <Propuesta a={a} asignacion={asignacion} periodo={periodo} cerrado={periodoCerrado} escala={{ min: institucion.escala_min }} recargarNada={() => setAviso('Actividad creada. Ábrela en la planilla.')} />
      )}
    </div>
  );
}

function Resumen({ a }: { a: Aprendizaje }) {
  const vinculados = a.estudiantes.filter((e) => e.vinculado);
  const conDatos = vinculados.filter((e) => Object.keys(e.puntajes).length > 0);
  const promedioModulo = (m: string) => {
    const v = vinculados.map((e) => e.puntajes[m]).filter((x): x is number => x !== undefined);
    return { n: v.length, promedio: v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length) : null };
  };
  return (
    <>
      <section className={CAJA}>
        <h2 className="font-bold text-cat3">Lo que se está enseñando ({a.modulos.length} módulos)</h2>
        <p className="text-sm text-fg-muted">
          {vinculados.length} de {a.estudiantes.length} estudiantes con cuenta vinculada; {conDatos.length} ya hicieron algo.
        </p>
        <ul className="divide-y divide-line text-sm">
          {a.modulos.map((m) => {
            const r = promedioModulo(m.id);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="mr-auto">{m.titulo}</span>
                <span className="text-fg-muted">{r.n} de {vinculados.length} lo intentaron</span>
                <span className={`min-w-[3rem] text-right font-bold tabular-nums ${r.promedio !== null && r.promedio < 60 ? 'text-n1' : ''}`}>{r.promedio ?? '—'}</span>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-fg-muted">El número es el promedio de los mejores puntajes de quienes lo intentaron.</p>
      </section>
      <section className={`${CAJA} overflow-x-auto`}>
        <h2 className="font-bold text-cat4">Estudiantes</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-fg-muted">
              <th scope="col">Estudiante</th>
              <th scope="col" className="text-center">Cuenta</th>
              <th scope="col" className="text-center">Módulos completos</th>
              <th scope="col" className="text-center">Última actividad</th>
            </tr>
          </thead>
          <tbody>
            {a.estudiantes.map((e) => (
              <tr key={e.id} className="border-t border-line">
                <th scope="row" className="py-1 text-left font-normal">{e.nombre}</th>
                <td className="text-center">{e.vinculado ? (e.inscrito ? 'Vinculada' : 'No inscrita en la clase') : 'Sin vincular'}</td>
                <td className="text-center tabular-nums">{e.vinculado ? `${e.completados} de ${a.modulos.length}` : '—'}</td>
                <td className="text-center">{e.ultima ? new Date(e.ultima).toLocaleDateString('es-CO', { dateStyle: 'medium' }) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

function Propuesta({ a, asignacion, periodo, cerrado, escala, recargarNada }: { a: Aprendizaje; asignacion: string; periodo: string; cerrado: boolean; escala: { min: number }; recargarNada: () => void }) {
  const { institucion } = useColegio();
  const [modulos, setModulos] = useState<string[]>(() => a.modulos.map((m) => m.id));
  const [cero, setCero] = useState(false);
  const [componente, setComponente] = useState(institucion.componentes[0]?.id ?? '');
  const [nombre, setNombre] = useState('Módulos de la app');
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const filas = proponerNotas(a.estudiantes, modulos, { sinHacerCuentaCero: cero, minima: escala.min });
  const conNota = filas.filter((f) => f.valor !== null);

  const crear = async () => {
    setOcupado(true);
    setMensaje('');
    try {
      const actividad = await guardarActividad(asignacion, periodo, componente, nombre);
      const respuestas = await guardarNotas(asignacion, conNota.map((f) => ({ actividad, estudiante: f.id, valor: f.valor, version: 0 })));
      const mal = respuestas.filter((r) => r.estado !== 'ok').length;
      setMensaje(mal ? `La actividad se creó, pero ${mal} notas no se pudieron guardar. Revísalas en la planilla.` : `Listo: se creó «${nombre}» con ${conNota.length} notas. Ya puedes corregirlas en la planilla.`);
      recargarNada();
    } catch (e) {
      setMensaje((e as Error).message === 'fuera_de_plazo' ? 'Estás fuera del plazo de registro de este periodo.' : 'No se pudo crear la actividad (¿periodo cerrado o fuera de plazo?).');
    }
    setOcupado(false);
  };

  return (
    <section className={CAJA}>
      <h2 className="font-bold text-cat5">Usar los resultados como nota</h2>
      <p className="text-sm text-fg-muted">Nada entra a la planilla hasta que lo confirmes. Crea una actividad nueva con estas notas, que puedes corregir una por una.</p>
      <fieldset>
        <legend className="text-sm font-semibold">Módulos que cuentan</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {a.modulos.map((m) => (
            <label key={m.id} className="flex min-h-[44px] items-center gap-3 rounded-xl px-2 hover:bg-surface-2">
              <input type="checkbox" className="h-5 w-5" checked={modulos.includes(m.id)} onChange={(e) => setModulos(e.target.checked ? [...modulos, m.id] : modulos.filter((x) => x !== m.id))} />
              <span className="text-sm">{m.titulo}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex min-h-[44px] items-center gap-3 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={cero} onChange={(e) => setCero(e.target.checked)} />
        Los módulos que no hizo valen 0
      </label>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-fg-muted">
              <th scope="col">Estudiante</th>
              <th scope="col" className="text-center">Hizo</th>
              <th scope="col" className="text-center">Nota propuesta</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id} className="border-t border-line">
                <th scope="row" className="py-1 text-left font-normal">{f.nombre}</th>
                <td className="text-center tabular-nums">{f.hechos} de {f.elegidos}</td>
                <td className={`text-center font-bold tabular-nums ${f.valor !== null && f.valor < institucion.nota_aprobacion ? 'text-n1' : ''}`}>{f.valor ?? 'sin nota'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-fg-muted">
          Componente
          <select className={CAMPO} value={componente} onChange={(e) => setComponente(e.target.value)}>
            {institucion.componentes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} ({c.peso} %)
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          Nombre de la actividad
          <input className={CAMPO} maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <button type="button" disabled={ocupado || cerrado || conNota.length === 0 || nombre.trim().length === 0} className={PRINCIPAL} onClick={() => void crear()}>
          {ocupado ? 'Creando…' : `Crear con ${conNota.length} notas`}
        </button>
      </div>
      {cerrado && <p className="text-sm text-n2">Este periodo está cerrado: elige uno abierto arriba.</p>}
      {mensaje && <p role="status" className="text-sm">{mensaje}</p>}
    </section>
  );
}
