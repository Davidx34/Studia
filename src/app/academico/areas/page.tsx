'use client';

// Areas del colegio: a que area pertenece cada asignatura y que areas coordina cada coordinador.
import { useCallback, useEffect, useState } from 'react';
import { alcanceCoordinador, areasExistentes, asignarAreas, cargarAreas, mensajeAreas, ponerArea, type Areas } from '@/lib/academico/areas';
import { categoria } from '@/lib/academico/colores';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';

export default function AreasPage() {
  const { institucion } = useColegio();
  const [datos, setDatos] = useState<Areas | null>(null);
  const [aviso, setAviso] = useState('');
  const [fallo, setFallo] = useState('');

  const cargar = useCallback(() => {
    cargarAreas(institucion.id).then(setDatos).catch(() => setFallo('No se pudo cargar. Revisa tu conexión.'));
  }, [institucion.id]);
  useEffect(cargar, [cargar]);

  if (!datos) return <p role="status" className="text-fg-muted">{fallo || 'Cargando…'}</p>;
  const existentes = areasExistentes(datos);
  const intentar = async (accion: () => Promise<unknown>, listo: string) => {
    try {
      await accion();
      await cargarAreas(institucion.id).then(setDatos);
      setAviso(listo);
    } catch (e) {
      setAviso(mensajeAreas(e));
    }
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Áreas y coordinación</h1>
      <p className="text-sm text-fg-muted">
        Cada asignatura pertenece a un área. Un coordinador con áreas asignadas solo ve y gestiona los cursos de esas áreas; sin áreas asignadas ve todo el colegio.
        {!datos.puede_editar && ' Solo rectoría o un coordinador sin restricción de área puede cambiar esto.'}
      </p>
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>

      <section className={CAJA}>
        <h2 className="font-bold text-cat1">Área de cada asignatura</h2>
        <datalist id="areas-existentes">
          {existentes.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
        <ul className="divide-y divide-line">
          {datos.asignaturas.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="mr-auto min-w-[10rem]">{s.nombre}</span>
              <input
                aria-label={`Área de ${s.nombre}`}
                className={`${CAMPO} w-64`}
                list="areas-existentes"
                defaultValue={s.area ?? ''}
                placeholder="Sin área"
                disabled={!datos.puede_editar}
                maxLength={60}
                onBlur={(e) => e.target.value.trim() !== (s.area ?? '') && void intentar(() => ponerArea(s.id, e.target.value), `Área de «${s.nombre}» guardada.`)}
              />
            </li>
          ))}
        </ul>
      </section>

      <section className={CAJA}>
        <h2 className="font-bold text-cat2">Coordinadores</h2>
        {datos.coordinadores.length === 0 && <p className="text-sm text-fg-muted">No hay coordinadores en este colegio.</p>}
        {datos.coordinadores.map((c) => (
          <article key={c.usuario} className="space-y-2 rounded-xl border border-line p-3">
            <p className="font-semibold">
              {c.nombre ?? c.correo ?? 'Coordinador'} <span className="text-sm font-normal text-fg-muted">· {alcanceCoordinador(c.areas)}</span>
            </p>
            {existentes.length === 0 ? (
              <p className="text-sm text-fg-muted">Primero asigna un área a las asignaturas.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {existentes.map((a, i) => {
                  const activa = c.areas.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      aria-pressed={activa}
                      disabled={!datos.puede_editar}
                      onClick={() => void intentar(() => asignarAreas(institucion.id, c.usuario, activa ? c.areas.filter((x) => x !== a) : [...c.areas, a]), 'Alcance guardado.')}
                      className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold disabled:opacity-60 ${activa ? `${categoria(i).fondo} ${categoria(i).texto} ${categoria(i).borde}` : 'border-line text-fg-muted hover:bg-surface-2'}`}
                    >
                      {activa ? '✓ ' : ''}
                      {a}
                    </button>
                  );
                })}
              </div>
            )}
          </article>
        ))}
        <p className="text-xs text-fg-muted">Sin ninguna área marcada, el coordinador ve todas. Quitar la última área le devuelve el acceso a todo el colegio.</p>
      </section>
    </>
  );
}
