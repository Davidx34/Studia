'use client';

// Detalle por actividades, asistencia dia por dia y constancias de recuperacion.
import { useEffect, useState } from 'react';
import { cargarPlanilla, cargarResumen, type Planilla } from '@/lib/academico/datos';
import { definitiva, nombreGrupo, type Componente } from '@/lib/academico/notas';
import { cursoDe, sumarAsistencia, type FilaDia, type FilaRecuperacion } from '@/lib/academico/reporteCompleto';
import { coma } from './Bloques';
import { AMBAR, Columnas, ROJO, color } from './Graficos';

const TH = 'p-1.5 text-left font-semibold text-fg-muted';
const TD = 'border-t border-line p-1.5 tabular-nums';
const vacio = (texto: string) => <p className="text-sm text-fg-muted">{texto}</p>;

export function Actividades({ institucion, periodo, curso, asignatura, componentes, corte }: { institucion: string; periodo: string; curso: string; asignatura: string; componentes: readonly Componente[]; corte: number }) {
  const llave = `${periodo}|${curso}|${asignatura}`;
  const [carga, setCarga] = useState<{ de: string; planilla: Planilla | null; fallo: string }>({ de: '', planilla: null, fallo: '' });
  useEffect(() => {
    if (!curso || !asignatura) return;
    let vivo = true;
    cargarResumen(institucion, periodo)
      .then((filas) => {
        const fila = filas.find((f) => f.asignatura === asignatura && nombreGrupo(f.grado, f.letra) === curso);
        if (!fila) throw new Error('sin curso');
        return cargarPlanilla(fila.asignacion, periodo);
      })
      .then((planilla) => vivo && setCarga({ de: llave, planilla, fallo: '' }))
      .catch(() => vivo && setCarga({ de: llave, planilla: null, fallo: 'No puedes ver la planilla de este curso o no se pudo cargar.' }));
    return () => {
      vivo = false;
    };
  }, [institucion, periodo, curso, asignatura, llave]);

  if (!curso || !asignatura) return vacio('Elige un curso y una asignatura en las opciones para ver el detalle.');
  if (carga.de !== llave) return <p role="status" className="text-sm text-fg-muted">Calculando…</p>;
  const p = carga.planilla;
  if (!p) return <p role="alert" className="text-sm text-danger">{carga.fallo}</p>;
  if (!p.actividades.length) return vacio('Este curso no tiene actividades en el periodo.');

  const valores = new Map(p.notas.map(([a, e, v]) => [`${a}|${e}`, v]));
  const componenteDe = (id: string) => componentes.find((c) => c.id === id);
  const celda = (v: number | null) => (v === null ? '—' : <span className={v < corte ? 'font-bold text-danger' : ''}>{coma(v)}</span>);
  const medias = p.actividades.map((a, i) => {
    const v = p.estudiantes.map((e) => valores.get(`${a.id}|${e.id}`) ?? null).filter((x): x is number => x !== null);
    const media = v.length ? Math.round((10 * v.reduce((s, x) => s + x, 0)) / v.length) / 10 : 0;
    return { nombre: `${i + 1}. ${a.nombre}`, valores: [media] };
  });
  return (
    <div className="space-y-4 overflow-x-auto">
      <p className="text-sm font-medium">Promedio del curso en cada actividad</p>
      <Columnas partes={[{ nombre: 'Promedio', color: color(0) }]} filas={medias} />
      <table className="w-full text-xs">
        <thead>
          <tr>
            <th scope="col" className={TH}>Estudiante</th>
            {p.actividades.map((a) => (
              <th key={a.id} scope="col" className={TH}>
                {a.nombre}
                <span className="block font-normal">
                  {componenteDe(a.componente_id)?.nombre} {componenteDe(a.componente_id)?.peso} %
                </span>
              </th>
            ))}
            <th scope="col" className={TH}>Definitiva</th>
          </tr>
        </thead>
        <tbody>
          {p.estudiantes.map((e) => {
            const notaDe = (a: string) => valores.get(`${a}|${e.id}`) ?? null;
            return (
              <tr key={e.id}>
                <th scope="row" className={`${TD} text-left font-normal`}>{e.nombre}</th>
                {p.actividades.map((a) => (
                  <td key={a.id} className={TD}>{celda(notaDe(a.id))}</td>
                ))}
                <td className={`${TD} font-semibold`}>{celda(definitiva(componentes, p.actividades, notaDe).valor)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const fechaLarga = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });

export function Dias({ filas }: { filas: readonly FilaDia[] }) {
  if (!filas.length) return vacio('No hay asistencia registrada en esas fechas.');
  const dias = sumarAsistencia(filas, (x) => x.fecha).sort((a, b) => a.clave.localeCompare(b.clave));
  return (
    <div className="space-y-4 overflow-x-auto">
      <Columnas
        partes={[{ nombre: 'Faltas', color: ROJO }, { nombre: 'Evasiones', color: color(6) }, { nombre: 'Retardos', color: AMBAR }]}
        filas={dias.map((d) => ({ nombre: d.clave.slice(8) + '/' + d.clave.slice(5, 7), valores: [d.faltas, d.evasiones, d.retardos] }))}
      />
      <table className="w-full text-xs">
        <thead>
          <tr>
            {['Día', 'Registros', 'Faltas', 'Evasiones', 'Retardos', 'Justificadas', 'Asistencia'].map((c) => (
              <th key={c} scope="col" className={TH}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dias.map((d) => (
            <tr key={d.clave}>
              {[fechaLarga(d.clave), d.clases, d.faltas, d.evasiones, d.retardos, d.justificadas, `${coma(d.asistencia)} %`].map((v, i) => (
                <td key={i} className={TD}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Una constancia por estudiante con nota de recuperacion; cada una sale en su propia hoja. */
export function Constancias({ filas, aprobacion, colegio, periodo, anio, firmas }: { filas: readonly FilaRecuperacion[]; aprobacion: number; colegio: string; periodo: string; anio: number; firmas: string[] }) {
  const conNota = filas.filter((f) => f.valor !== null);
  if (!conNota.length) return vacio('No hay recuperaciones con nota para estas opciones.');
  const estudiantes = Array.from(new Set(conNota.map((f) => f.estudiante)));
  const hoy = new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <div className="space-y-6">
      {estudiantes.map((id, i) => {
        const suyas = conNota.filter((f) => f.estudiante === id);
        return (
          <section key={id} className={`break-inside-avoid space-y-3 rounded-xl border border-line p-4 text-sm print:border-0 ${i < estudiantes.length - 1 ? 'print:break-after-page' : ''}`}>
            <h3 className="text-center font-semibold">{colegio}</h3>
            <p className="text-center text-xs uppercase tracking-wide">Constancia de recuperación</p>
            <p>
              Hace constar que <strong>{suyas[0].nombre}</strong>, del curso {cursoDe(suyas[0])}, presentó actividades de recuperación en el {periodo.toLowerCase()} del año lectivo {anio}, con estos resultados:
            </p>
            <table className="w-full text-xs">
              <thead>
                <tr>
                  {['Asignatura', 'Nota', 'Resultado'].map((c) => (
                    <th key={c} scope="col" className={TH}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {suyas.map((f) => (
                  <tr key={f.asignatura}>
                    <td className={TD}>{f.asignatura}</td>
                    <td className={TD}>{coma(f.valor)}</td>
                    <td className={TD}>{(f.valor as number) >= aprobacion ? 'Aprobada' : 'No aprobada'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-fg-muted">Nota mínima para aprobar: {aprobacion}. Expedida el {hoy}.</p>
            <div className="flex flex-wrap gap-8 pt-10">
              {firmas.map((f, j) => (
                <p key={`${f}${j}`} className="min-w-[10rem] flex-1 border-t border-fg pt-1 text-xs">{f}</p>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
