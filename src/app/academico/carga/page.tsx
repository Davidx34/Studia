'use client';

// Carga academica: que dicta cada docente y cuantas horas, y (coordinacion) cambiar el docente de un curso.
import { useState } from 'react';
import { asignarDocente, horasPorDocente } from '@/lib/academico/colegio';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';
import { useCarga } from '../useCarga';

const CAMPO = 'min-h-[44px] rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';

export default function CargaPage() {
  const { institucion } = useColegio();
  const { carga, aviso, cambiar } = useCarga(institucion.id);
  const [docente, setDocente] = useState('');

  if (!carga) return <p role="status" className="text-fg-muted">{aviso || 'Cargando…'}</p>;
  const horas = horasPorDocente(carga);
  const docentes = [...carga.docentes].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const elegido = docentes.find((d) => d.id === docente) ?? docentes[0];
  const suyas = elegido ? carga.asignaciones.filter((a) => a.docente === elegido.id) : [];
  const sinDocente = carga.asignaciones.filter((a) => !a.docente);

  const fila = (a: (typeof carga.asignaciones)[number]) => (
    <li key={a.id} className="flex flex-wrap items-center gap-2 p-2 sm:px-4">
      <p className="mr-auto">
        <span className="font-semibold">{nombreGrupo(a.grado, a.letra)}</span> · {a.asignatura}
        <span className="ml-2 text-xs text-fg-muted">{carga.horario.filter((h) => h[3] === a.id).length} h</span>
      </p>
      {carga.puede_editar && (
        <select aria-label={`Docente de ${a.asignatura} en ${nombreGrupo(a.grado, a.letra)}`} className={CAMPO} value={a.docente ?? ''} onChange={(e) => void cambiar(() => asignarDocente(a.id, e.target.value || null))}>
          <option value="">Sin docente</option>
          {docentes.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nombre}
            </option>
          ))}
        </select>
      )}
    </li>
  );

  return (
    <>
      <h1 className="text-2xl font-bold">Carga académica</h1>
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>
      {sinDocente.length > 0 && (
        <section className="rounded-2xl border border-n1 bg-surface">
          <h2 className="p-3 font-bold text-n1">Cursos sin docente ({sinDocente.length})</h2>
          <ul className="divide-y divide-line">{sinDocente.map(fila)}</ul>
        </section>
      )}
      {elegido ? (
        <>
          <label className="block text-sm text-fg-muted">
            Docente
            <select className={`${CAMPO} block w-full sm:w-96`} value={elegido.id} onChange={(e) => setDocente(e.target.value)}>
              {docentes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nombre} ({horas.get(d.id) ?? 0} h)
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-fg-muted">
            {suyas.length} cursos · {horas.get(elegido.id) ?? 0} horas a la semana
          </p>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">{suyas.map(fila)}</ul>
        </>
      ) : (
        <p className="rounded-xl border border-line bg-surface p-6 text-center">No hay docentes con cursos.</p>
      )}
    </>
  );
}
