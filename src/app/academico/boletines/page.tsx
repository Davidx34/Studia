'use client';

// Boletines de un curso (para imprimir o guardar como PDF) y resultado de promocion.
import { useEffect, useState } from 'react';
import { acumulado, cargarBoletines, NOMBRE_PROMOCION, promocion, type Boletines, type EstudianteBoletin, type Promocion } from '@/lib/academico/boletin';
import { tonoNivel } from '@/lib/academico/colores';
import { indiceNivel } from '@/lib/academico/reportes';
import { Selectores, useEleccion } from '../Eleccion';
import { useColegio } from '../Marco';

const BOTON = 'min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2';
const TONO: Record<Promocion, string> = { promovido: 'bg-n4/15 text-n4', no_promovido: 'bg-n1/15 text-n1', en_curso: 'bg-surface-2 text-fg-muted' };

export default function BoletinesPage() {
  const { institucion } = useColegio();
  const eleccion = useEleccion(institucion);
  const { asignacion, periodo, grupo } = eleccion;
  if (!asignacion || !periodo) return <p className="rounded-xl border border-line bg-surface p-6 text-center">No hay cursos para mostrar.</p>;
  return (
    <>
      <h1 className="text-2xl font-bold print:hidden">Boletines</h1>
      <Selectores eleccion={eleccion} conAsignatura={false} />
      <Curso key={`${asignacion.id}.${periodo.id}`} asignacion={asignacion.id} periodo={periodo.id} titulo={`${grupo} · ${periodo.nombre}`} />
    </>
  );
}

function Curso({ asignacion, periodo, titulo }: { asignacion: string; periodo: string; titulo: string }) {
  const { institucion, niveles } = useColegio();
  const [datos, setDatos] = useState<Boletines | null>(null);
  const [fallo, setFallo] = useState('');
  const [ver, setVer] = useState<string[]>([]);
  const [imprimir, setImprimir] = useState(0);

  useEffect(() => {
    cargarBoletines(asignacion, periodo)
      .then(setDatos)
      .catch((e: { code?: string }) => setFallo(e.code === '42501' ? 'Los boletines los generan rectoría, coordinación y secretaría.' : 'No se pudieron cargar los boletines. Revisa tu conexión.'));
  }, [asignacion, periodo]);

  useEffect(() => {
    if (imprimir > 0) window.print();
  }, [imprimir]);

  if (fallo) return <p role="alert" className="rounded-xl border border-line bg-surface p-4">{fallo}</p>;
  if (!datos) return <p role="status" className="text-fg-muted">Preparando los boletines…</p>;

  const filas = datos.estudiantes.map((e) => ({ e, p: promocion(e, datos, institucion.nota_aprobacion) }));
  const abrir = (ids: string[], tambienImprimir: boolean) => {
    setVer(ids);
    if (tambienImprimir) setImprimir((n) => n + 1);
  };

  return (
    <>
      <div className="space-y-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm text-fg-muted">
            Se puede perder hasta {datos.max_reprobadas} asignaturas y ser promovido. El resultado aparece al pedir el último periodo con todas las notas.
          </p>
          <button type="button" className="min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary" onClick={() => abrir(datos.estudiantes.map((e) => e.id), true)}>
            Imprimir todo el curso
          </button>
        </div>
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {filas.map(({ e, p }, i) => (
            <li key={e.id} className="flex flex-wrap items-center gap-2 p-2 sm:px-4">
              <p className="mr-auto">
                <span className="mr-2 text-xs text-fg-muted">{i + 1}</span>
                {e.nombre}
                {p.perdidas.length > 0 && <span className="block text-xs text-n1">Va perdiendo: {p.perdidas.join(', ')}</span>}
              </p>
              <span className={`rounded-lg px-2 py-1 text-xs font-bold ${TONO[p.estado]}`}>{NOMBRE_PROMOCION[p.estado]}</span>
              <button type="button" className={BOTON} aria-expanded={ver.length === 1 && ver[0] === e.id} onClick={() => abrir(ver.length === 1 && ver[0] === e.id ? [] : [e.id], false)}>
                Ver
              </button>
              <button type="button" className={BOTON} onClick={() => abrir([e.id], true)}>
                Imprimir
              </button>
            </li>
          ))}
        </ul>
      </div>

      {filas
        .filter(({ e }) => ver.includes(e.id))
        .map(({ e, p }) => (
          <Hoja key={e.id} e={e} datos={datos} resultado={p} titulo={titulo} colegio={institucion.nombre} anio={institucion.anio} logo={institucion.logo_url} niveles={niveles} />
        ))}
    </>
  );
}

function Hoja({
  e,
  datos,
  resultado,
  titulo,
  colegio,
  anio,
  logo,
  niveles,
}: {
  e: EstudianteBoletin;
  datos: Boletines;
  resultado: { estado: Promocion; perdidas: string[] };
  titulo: string;
  colegio: string;
  anio: number;
  logo: string | null;
  niveles: ReturnType<typeof useColegio>['niveles'];
}) {
  const etiqueta = (nota: number | null) => {
    if (nota === null) return null;
    const i = indiceNivel(niveles, nota);
    return i < 0 ? null : { nombre: niveles[i].nombre, tono: tonoNivel(i, niveles.length) };
  };
  return (
    <article className="break-after-page space-y-3 rounded-2xl border border-line bg-surface p-4 print:rounded-none print:border-0 print:bg-white print:p-0 print:text-black print:[&_*]:!text-black">
      <header className="flex items-center gap-3 border-b-2 border-cat1 pb-2">
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" className="h-14 w-14 object-contain" />
        )}
        <div>
          <p className="text-lg font-bold">{colegio}</p>
          <p className="text-sm">
            Boletín {anio} · {titulo}
          </p>
        </div>
      </header>
      <p className="font-semibold">{e.nombre}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left">
              <th scope="col" className="py-1 pr-2">Asignatura</th>
              {datos.periodos.map((p) => (
                <th key={p.numero} scope="col" className="px-1 text-center">P{p.numero}</th>
              ))}
              <th scope="col" className="px-1 text-center">Acum.</th>
              <th scope="col" className="pl-2">Desempeño</th>
            </tr>
          </thead>
          <tbody>
            {e.asignaturas.map((a) => {
              const total = acumulado(a.notas, datos.periodos);
              const n = etiqueta(total);
              return (
                <tr key={a.nombre} className="border-b border-line align-top">
                  <th scope="row" className="py-1 pr-2 text-left font-medium">
                    {a.nombre}
                    {a.docente && <span className="block text-xs font-normal text-fg-muted">{a.docente}</span>}
                    {a.logros.map((l, i) => (
                      <span key={i} className="block text-xs font-normal">• {l}</span>
                    ))}
                    {a.observacion && <span className="block text-xs font-normal italic">{a.observacion}</span>}
                  </th>
                  {datos.periodos.map((p) => (
                    <td key={p.numero} className="px-1 text-center tabular-nums">{a.notas[String(p.numero)] ?? '—'}</td>
                  ))}
                  <td className="px-1 text-center font-bold tabular-nums">{total ?? '—'}</td>
                  <td className="pl-2">{n && <span className={`rounded px-1 text-xs font-semibold ${n.tono.fondo} ${n.tono.texto}`}>{n.nombre}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-sm">
        Asistencia del año a la fecha: faltas {e.asistencia.faltas} · retardos {e.asistencia.retardos} · evasiones {e.asistencia.evasiones} · justificadas {e.asistencia.justificadas}
      </p>
      <p className="text-sm font-semibold">
        {NOMBRE_PROMOCION[resultado.estado]}
        {resultado.perdidas.length > 0 && ` · por debajo de la nota de aprobación: ${resultado.perdidas.join(', ')}`}
      </p>
      <div className="flex gap-8 pt-10 text-sm">
        <p className="flex-1 border-t border-line-strong pt-1">Rectoría</p>
        <p className="flex-1 border-t border-line-strong pt-1">Dirección de grupo</p>
      </div>
    </article>
  );
}
