'use client';

// Horario semanal por curso (coordinacion lo edita) o por docente.
import { useState } from 'react';
import { DIAS, ponerHorario } from '@/lib/academico/colegio';
import { categoria } from '@/lib/academico/colores';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';
import { useCarga } from '../useCarga';

const CAMPO = 'min-h-[44px] rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';

export default function HorariosPage() {
  const { institucion } = useColegio();
  const { carga, aviso, cambiar } = useCarga(institucion.id);
  const [vista, setVista] = useState<'curso' | 'docente'>('curso');
  const [elegido, setElegido] = useState('');

  if (!carga) return <p role="status" className="text-fg-muted">{aviso || 'Cargando…'}</p>;

  const grupos = Array.from(new Map(carga.asignaciones.map((a) => [a.grupo, nombreGrupo(a.grado, a.letra)])));
  const docentes = [...carga.docentes].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map((d) => [d.id, d.nombre] as [string, string]);
  const opciones = vista === 'curso' ? grupos : docentes;
  const actual = opciones.find(([id]) => id === elegido) ?? opciones[0];
  if (!actual) return <p className="rounded-xl border border-line bg-surface p-6 text-center">No hay horario para mostrar.</p>;

  const porId = new Map(carga.asignaciones.map((a) => [a.id, a]));
  const asignaturas = Array.from(new Set(carga.asignaciones.map((a) => a.asignatura)));
  const celdas = carga.horario.filter(([grupo, , , a]) => (vista === 'curso' ? grupo === actual[0] : porId.get(a)?.docente === actual[0]));
  const ultima = Math.max(6, ...carga.horario.map((h) => h[2]));
  const editable = carga.puede_editar && vista === 'curso';
  const delGrupo = carga.asignaciones.filter((a) => a.grupo === actual[0]);

  return (
    <>
      <h1 className="text-2xl font-bold">Horario · {actual[1]}</h1>
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <div role="group" aria-label="Ver por" className="flex gap-1">
          {(['curso', 'docente'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={vista === v} onClick={() => { setVista(v); setElegido(''); }} className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold ${vista === v ? 'border-cat1 bg-cat1/15 text-cat1' : 'border-line text-fg-muted'}`}>
              Por {v}
            </button>
          ))}
        </div>
        <label className="text-sm text-fg-muted">
          <span className="block">{vista === 'curso' ? 'Curso' : 'Docente'}</span>
          <select className={CAMPO} value={actual[0]} onChange={(e) => setElegido(e.target.value)}>
            {opciones.map(([id, nombre]) => (
              <option key={id} value={id}>
                {nombre}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => window.print()} className="ml-auto min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium">
          Imprimir o PDF
        </button>
      </div>
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted print:hidden">{aviso}</p>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[40rem] table-fixed border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-14 border border-line p-2">Hora</th>
              {DIAS.map((d) => (
                <th key={d} scope="col" className="border border-line p-2">{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: ultima }, (_, i) => i + 1).map((hora) => (
              <tr key={hora}>
                <th scope="row" className="border border-line p-2">{hora}.ª</th>
                {DIAS.map((d, i) => {
                  const dia = i + 1;
                  const a = porId.get(celdas.find((c) => c[1] === dia && c[2] === hora)?.[3] ?? '');
                  const tono = a ? categoria(asignaturas.indexOf(a.asignatura)) : null;
                  return (
                    <td key={d} className={`border border-line p-1 align-top ${tono?.fondo ?? ''}`}>
                      {editable ? (
                        <select aria-label={`${d}, ${hora}.ª hora`} className={`min-h-[44px] w-full rounded-lg bg-transparent text-sm ${tono?.texto ?? 'text-fg-muted'}`} value={a?.id ?? ''} onChange={(e) => void cambiar(() => ponerHorario(actual[0], dia, hora, e.target.value || null))}>
                          <option value="">Libre</option>
                          {delGrupo.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.asignatura}
                            </option>
                          ))}
                        </select>
                      ) : a ? (
                        <p className={`p-1 font-semibold ${tono?.texto}`}>
                          {a.asignatura}
                          <span className="block text-xs font-normal text-fg-muted">{vista === 'curso' ? a.docente_nombre : nombreGrupo(a.grado, a.letra)}</span>
                        </p>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
