'use client';

// Directorio: personal del colegio y, para quien administra, contacto de las familias.
import { useEffect, useState } from 'react';
import { NOMBRE_ROL, type Rol } from '@/lib/academico/roles';
import { cargarDirectorio, type Directorio } from '@/lib/academico/secretaria';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';

export default function DirectorioPage() {
  const { institucion } = useColegio();
  const [d, setD] = useState<Directorio | null>(null);
  const [fallo, setFallo] = useState('');
  const [buscar, setBuscar] = useState('');

  useEffect(() => {
    cargarDirectorio(institucion.id).then(setD).catch(() => setFallo('No se pudo cargar el directorio.'));
  }, [institucion.id]);

  if (!d) return <p role="status" className="text-fg-muted">{fallo || 'Cargando…'}</p>;
  const q = buscar.trim().toLowerCase();
  const estudiantes = d.estudiantes.filter((e) => !q || `${e.nombre} ${e.acudiente ?? ''} ${nombreGrupo(e.grado, e.letra)}`.toLowerCase().includes(q));

  return (
    <>
      <h1 className="text-2xl font-bold">Directorio</h1>
      <section className={CAJA}>
        <h2 className="font-bold text-cat1">Personal</h2>
        <ul className="divide-y divide-line text-sm">
          {d.personal.map((p, i) => (
            <li key={i} className="flex flex-wrap gap-2 py-2">
              <span className="mr-auto font-semibold">{p.nombre ?? 'Sin nombre'}</span>
              <span className="text-fg-muted">{p.roles.map((r) => NOMBRE_ROL[r as Rol] ?? r).join(', ')}</span>
              {p.correo && (
                <a className="text-primary underline" href={`mailto:${p.correo}`}>
                  {p.correo}
                </a>
              )}
            </li>
          ))}
        </ul>
      </section>
      {d.estudiantes.length > 0 && (
        <section className={`${CAJA} overflow-x-auto`}>
          <h2 className="font-bold text-cat2">Familias</h2>
          <label className="block max-w-sm text-sm text-fg-muted">
            Buscar por estudiante, acudiente o curso
            <input className={CAMPO} value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          </label>
          <p className="text-xs text-fg-muted">{estudiantes.length} estudiantes{estudiantes.length > 80 ? ', se muestran 80: usa la búsqueda' : ''}. Datos personales: úsalos solo para fines del colegio.</p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-fg-muted">
                <th scope="col">Estudiante</th>
                <th scope="col">Curso</th>
                <th scope="col">Acudiente</th>
                <th scope="col">Teléfono</th>
                <th scope="col">Correo</th>
              </tr>
            </thead>
            <tbody>
              {estudiantes.slice(0, 80).map((e, i) => (
                <tr key={i} className="border-t border-line">
                  <th scope="row" className="py-1 text-left font-normal">{e.nombre}</th>
                  <td>{nombreGrupo(e.grado, e.letra)}</td>
                  <td>{e.acudiente ? `${e.acudiente}${e.parentesco ? ` (${e.parentesco})` : ''}` : '—'}</td>
                  <td>{e.telefono || '—'}</td>
                  <td>{e.correo || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
