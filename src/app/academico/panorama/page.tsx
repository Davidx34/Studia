'use client';

// Aprendizaje del colegio: el analisis del proceso (rectoria y coordinacion) y la participacion por grado y asignatura.
import { useEffect, useState } from 'react';
import { agruparPanorama, cargarPanorama, type FilaPanorama } from '@/lib/academico/aprendizaje';
import { porcentaje } from '@/lib/academico/reportes';
import { useColegio } from '../Marco';
import { Direccion } from './Direccion';

export default function PanoramaPage() {
  const { institucion } = useColegio();
  const dirige = institucion.roles.some((r) => r === 'rector' || r === 'coordinador');
  const [vista, setVista] = useState<'proceso' | 'participacion'>(dirige ? 'proceso' : 'participacion');
  return (
    <>
      <h1 className="text-2xl font-bold">Aprendizaje del colegio</h1>
      {dirige && (
        <div role="group" aria-label="Vista" className="flex flex-wrap gap-1">
          {([['proceso', 'Análisis del proceso'], ['participacion', 'Participación por grado']] as const).map(([v, nombre]) => (
            <button key={v} type="button" aria-pressed={v === vista} onClick={() => setVista(v)} className={`min-h-[44px] rounded-xl border px-4 text-sm ${v === vista ? 'border-primary bg-primary/10 font-semibold text-primary-text' : 'border-line text-fg-muted'}`}>
              {nombre}
            </button>
          ))}
        </div>
      )}
      {vista === 'proceso' ? <Direccion /> : <Participacion />}
    </>
  );
}

function Participacion() {
  const { institucion } = useColegio();
  const [filas, setFilas] = useState<FilaPanorama[] | null>(null);
  const [fallo, setFallo] = useState('');

  useEffect(() => {
    cargarPanorama(institucion.id)
      .then(setFilas)
      .catch((e: { code?: string }) => setFallo(e.code === '42501' ? 'Este panorama lo ven rectoría, coordinación y secretaría.' : 'No se pudo cargar. Revisa tu conexión.'));
  }, [institucion.id]);

  if (!filas) return <p role="status" className="rounded-xl border border-line bg-surface p-4">{fallo || 'Calculando…'}</p>;
  const grupos = agruparPanorama(filas);
  const conectados = filas.filter((f) => f.vinculada).length;

  return (
    <>
      <p className="text-sm text-fg-muted">
        {conectados} de {filas.length} cursos-asignatura tienen una clase de Stud.ia vinculada. Se muestra participación y avance; es un apoyo para ver dónde acompañar, no una calificación de docentes.
      </p>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-fg-muted">
              <th scope="col" className="p-3">Grado</th>
              <th scope="col" className="p-3">Asignatura</th>
              <th scope="col" className="p-3 text-center">Cursos conectados</th>
              <th scope="col" className="p-3 text-center">Estudiantes con cuenta</th>
              <th scope="col" className="p-3 text-center">Activos 14 días</th>
              <th scope="col" className="p-3 text-center">Módulos completos</th>
              <th scope="col" className="p-3 text-center">Puntaje medio</th>
              <th scope="col" className="p-3">Último módulo publicado</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <tr key={`${g.grado}|${g.asignatura}`} className="border-b border-line last:border-0">
                <th scope="row" className="p-3 text-left font-medium">{g.grado}.º</th>
                <td className="p-3">{g.asignatura}</td>
                <td className={`p-3 text-center tabular-nums ${g.vinculados_cursos === 0 ? 'text-fg-muted' : ''}`}>{g.vinculados_cursos} de {g.cursos}</td>
                <td className="p-3 text-center tabular-nums">{g.estudiantes || '—'}</td>
                <td className="p-3 text-center tabular-nums">{g.estudiantes ? `${porcentaje(g.activos, g.estudiantes)} %` : '—'}</td>
                <td className="p-3 text-center tabular-nums">{g.completado !== null ? `${g.completado} %` : '—'}</td>
                <td className="p-3 text-center tabular-nums">{g.promedio ?? '—'}</td>
                <td className="p-3">{g.ultima ? new Date(g.ultima).toLocaleDateString('es-CO', { dateStyle: 'medium' }) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-fg-muted">«Activos» son estudiantes con cuenta vinculada que hicieron algo en los últimos 14 días. Con pocos estudiantes vinculados, las cifras no permiten sacar conclusiones.</p>
    </>
  );
}
