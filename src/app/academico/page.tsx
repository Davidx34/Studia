'use client';

// Inicio del control academico: como va el periodo y por donde empezar.
import Link from 'next/link';
import { BarChart3, CalendarCheck, ClipboardList } from 'lucide-react';
import { categoria } from '@/lib/academico/colores';
import { nombreGrupo } from '@/lib/academico/notas';
import { porcentaje, total } from '@/lib/academico/reportes';
import { Cifra, Distribucion, Leyenda } from './Graficas';
import { useColegio } from './Marco';
import { useResumen } from './useResumen';

const ACCESOS = [
  { href: '/academico/planilla', titulo: 'Planilla', texto: 'Registrar y corregir las notas del periodo.', icono: ClipboardList, tono: 1 },
  { href: '/academico/asistencia', titulo: 'Asistencia', texto: 'Tomar lista de cada clase en segundos.', icono: CalendarCheck, tono: 4 },
  { href: '/academico/reportes', titulo: 'Reportes', texto: 'Comparar grados y asignaturas, y exportar a Excel.', icono: BarChart3, tono: 3 },
] as const;

export default function InicioAcademico() {
  const { institucion, niveles } = useColegio();
  const periodo = institucion.periodos.find((p) => !p.cerrado) ?? institucion.periodos[institucion.periodos.length - 1];
  const { filas, fallo } = useResumen(institucion.id, periodo.id);
  const todo = filas ? total(filas) : null;

  const atencion = (filas ?? [])
    .filter((f) => f.con_nota >= 5 && f.niveles[0] > 0)
    .sort((a, b) => b.niveles[0] / b.con_nota - a.niveles[0] / a.con_nota)
    .slice(0, 6);

  return (
    <>
      <h1 className="text-2xl font-bold">{periodo.nombre}: cómo va</h1>

      <div className="grid gap-3 sm:grid-cols-3">
        {ACCESOS.map(({ href, titulo, texto, icono: Icono, tono }) => {
          const t = categoria(tono);
          return (
            <Link key={href} href={href} className={`flex min-h-[44px] items-center gap-4 rounded-2xl border p-4 transition hover:brightness-110 motion-reduce:transition-none ${t.fondo} ${t.borde}`}>
              <Icono aria-hidden="true" className={`h-8 w-8 shrink-0 ${t.texto}`} />
              <span>
                <span className={`block text-lg font-bold ${t.texto}`}>{titulo}</span>
                <span className="block text-sm text-fg">{texto}</span>
              </span>
            </Link>
          );
        })}
      </div>

      {fallo && !filas && <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm">No se pudieron calcular las cifras. La planilla sigue disponible.</p>}
      {!fallo && !filas && <p role="status" className="text-fg-muted">Calculando las cifras del periodo…</p>}

      {todo && filas && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Cifra titulo="Promedio" valor={todo.promedio === null ? '—' : String(todo.promedio).replace('.', ',')} detalle={`sobre ${todo.con_nota} definitivas`} tono={0} />
            <Cifra titulo="Van perdiendo" valor={`${porcentaje(todo.perdidas, todo.con_nota)} %`} detalle={`${todo.perdidas} definitivas bajo ${institucion.nota_aprobacion}`} tono={3} />
            <Cifra titulo="Notas registradas" valor={`${porcentaje(todo.puestas, todo.esperadas)} %`} detalle={`faltan ${todo.esperadas - todo.puestas}`} tono={1} />
            <Cifra titulo="Cursos y asignaturas" valor={String(filas.length)} detalle="planillas a tu cargo" tono={2} />
          </div>

          <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
            <h2 className="font-bold">Distribución de las definitivas</h2>
            <Distribucion niveles={niveles} cuentas={todo.niveles} />
            <Leyenda niveles={niveles} maximo={institucion.escala_max} />
          </section>

          {atencion.length > 0 && (
            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="font-bold">Donde más estudiantes van perdiendo</h2>
              <ul className="mt-2 divide-y divide-line">
                {atencion.map((f) => (
                  <li key={f.asignacion}>
                    <Link href={`/academico/planilla?asignacion=${f.asignacion}&periodo=${periodo.id}`} className="flex min-h-[44px] items-center gap-3 py-2 hover:bg-surface-2">
                      <span className="mr-auto">
                        {nombreGrupo(f.grado, f.letra)} · {f.asignatura}
                      </span>
                      <span className="rounded-lg bg-n1/15 px-2 py-1 text-sm font-bold text-n1">
                        {f.niveles[0]} de {f.con_nota}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
