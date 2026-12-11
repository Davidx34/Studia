'use client';

// Como esta aprendiendo la clase elegida: de donde partio cada tema, quien necesita que, y preguntas para pensar la ensenanza.
import Link from 'next/link';
import { COLOR_PERFIL, Temas } from '@/app/academico/aprendizaje/Proceso';
import { AZUL, Columnas, Dona } from '@/app/academico/reportes/Graficos';
import { Ficha } from '@/app/academico/reportes/Interactivo';
import { Seccion } from '@/components/soi/Pagina';
import { MINIMO_TOTAL, PERFILES, SEMANAS, type Perfil } from '@/lib/academico/proceso';
import { CORTE, type ProcesoClase as Datos } from '@/lib/teacher/proceso';

const ORDEN: Perfil[] = ['se_atasca', 'poco_constante', 'sin_evidencia', 'avanza', 'persevera', 'solido'];

export default function ProcesoClase({ proceso }: { proceso: Datos }) {
  const { lecturas, temas, pensar, actividad, conDatos } = proceso;
  if (!conDatos) {
    return (
      <Seccion titulo="Cómo está aprendiendo la clase">
        <p className="text-sm text-fg-muted">Aparecerá cuando alguien haya respondido al menos {MINIMO_TOTAL} preguntas.</p>
      </Seccion>
    );
  }
  const grupos = ORDEN.map((p) => ({ perfil: p, quienes: lecturas.filter((l) => l.perfil === p) })).filter((g) => g.quienes.length);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Seccion titulo="De dónde partieron y dónde están" detalle={`${proceso.inicial} % al primer intento → ${proceso.dominio} % ahora`} className="lg:col-span-2">
        <Temas temas={temas} corte={CORTE} />
      </Seccion>

      <Seccion titulo="Cómo aprende cada quien">
        <Dona pie="estudiantes" partes={ORDEN.map((p) => ({ nombre: PERFILES[p].nombre, color: COLOR_PERFIL[p], valor: lecturas.filter((l) => l.perfil === p).length }))} />
        <ul className="mt-3 divide-y divide-line">
          {grupos.map((g) => (
            <li key={g.perfil}>
              <details>
                <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
                  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLOR_PERFIL[g.perfil] }} />
                  <b>{PERFILES[g.perfil].nombre}</b>
                  <span className="ml-auto tabular-nums text-fg-muted">{g.quienes.length}</span>
                </summary>
                <p className="text-sm text-fg-muted">{PERFILES[g.perfil].lectura}</p>
                <ul className="mb-2 mt-1 text-sm">
                  {g.quienes.map((l) => (
                    <li key={l.id} className="flex flex-wrap justify-between gap-2">
                      <Link href={`/teacher/students/${l.id}`} className="text-primary-text hover:underline">{l.nombre}</Link>
                      <span className="tabular-nums text-fg-muted">{l.dominio === null ? 'sin datos suficientes' : `${l.inicial} % → ${l.dominio} %`}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      </Seccion>

      <Seccion titulo="Constancia" detalle={`respuestas por semana, últimas ${SEMANAS}`} className="self-start">
        <Columnas partes={[{ nombre: 'Respuestas', color: AZUL }]} filas={actividad.map((n, i) => ({ nombre: i === SEMANAS - 1 ? 'Esta' : `-${SEMANAS - 1 - i}`, valores: [n] }))} />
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
      </Seccion>
      <Ficha />
    </div>
  );
}
