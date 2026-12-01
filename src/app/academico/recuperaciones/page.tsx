'use client';

// Quienes van perdiendo en un curso y asignatura, y su nota de recuperacion.
import { useCallback, useEffect, useState } from 'react';
import { cargarRecuperaciones, efectiva, guardarRecuperacion, type Recuperaciones } from '@/lib/academico/ajustes';
import { leerNota } from '@/lib/academico/notas';
import { Selectores, useEleccion } from '../Eleccion';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';

export default function RecuperacionesPage() {
  const { institucion } = useColegio();
  const eleccion = useEleccion(institucion);
  const { asignacion, periodo } = eleccion;
  if (!asignacion || !periodo) return <p className="rounded-xl border border-line bg-surface p-6 text-center">Todavía no tienes cursos asignados.</p>;
  return (
    <>
      <h1 className="text-2xl font-bold">Recuperaciones</h1>
      <Selectores eleccion={eleccion} />
      <Lista key={`${asignacion.id}.${periodo.id}`} asignacion={asignacion.id} periodo={periodo.id} />
    </>
  );
}

function Lista({ asignacion, periodo }: { asignacion: string; periodo: string }) {
  const { institucion } = useColegio();
  const [datos, setDatos] = useState<Recuperaciones | null>(null);
  const [aviso, setAviso] = useState('');
  const aprobacion = institucion.nota_aprobacion;

  const cargar = useCallback(async () => {
    try {
      setDatos(await cargarRecuperaciones(asignacion, periodo));
    } catch {
      setAviso('No se pudo cargar. Revisa tu conexión.');
    }
  }, [asignacion, periodo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!datos) return <p role="status" className="text-fg-muted">{aviso || 'Cargando…'}</p>;
  const perdidas = datos.estudiantes.filter((e) => (e.definitiva !== null && e.definitiva < aprobacion) || e.recuperacion !== null);

  const guardar = async (estudiante: string, texto: string, nota: string) => {
    const valor = leerNota(texto, { min: institucion.escala_min, max: institucion.escala_max, aprobacion });
    if (valor === undefined) return setAviso(`«${texto}» no es una nota: escribe un número entero de ${institucion.escala_min} a ${institucion.escala_max}.`);
    setAviso('Guardando…');
    try {
      await guardarRecuperacion(asignacion, periodo, estudiante, valor, nota);
      await cargar();
      setAviso('Guardado.');
    } catch {
      setAviso('No se pudo guardar. Revisa tu conexión.');
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">
        La recuperación solo cambia una definitiva perdida (menos de {aprobacion}) y puede subirla hasta {datos.maxima}. Nunca la baja.
      </p>
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>
      {perdidas.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface p-6 text-center">Nadie va perdiendo en este periodo.</p>
      ) : (
        <ul className="space-y-2">
          {perdidas.map((e) => {
            const final = e.final !== undefined ? e.final : efectiva(e.definitiva, e.recuperacion, aprobacion, datos.maxima);
            return (
              <li key={`${e.id}.${e.recuperacion}.${e.nota}`} className="rounded-2xl border border-line bg-surface p-3">
                <form
                  className="flex flex-wrap items-end gap-3"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    const f = new FormData(ev.currentTarget);
                    void guardar(e.id, String(f.get('valor') ?? ''), String(f.get('nota') ?? ''));
                  }}
                >
                  <p className="mr-auto min-w-[10rem]">
                    <span className="font-semibold">{e.nombre}</span>
                    <span className="block text-xs text-fg-muted">
                      Definitiva {e.definitiva ?? '—'} → queda en <strong className={final !== null && final < aprobacion ? 'text-n1' : 'text-n4'}>{final ?? '—'}</strong>
                    </span>
                  </p>
                  <label className="text-sm text-fg-muted">
                    <span className="block">Recuperación</span>
                    <input name="valor" inputMode="numeric" className={`${CAMPO} w-24 text-center`} defaultValue={e.recuperacion ?? ''} readOnly={!datos.puede_editar} />
                  </label>
                  <label className="min-w-[12rem] flex-1 text-sm text-fg-muted">
                    <span className="block">Qué presentó</span>
                    <input name="nota" maxLength={400} className={`${CAMPO} w-full`} defaultValue={e.nota} readOnly={!datos.puede_editar} />
                  </label>
                  {datos.puede_editar && (
                    <button type="submit" className="min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary">
                      Guardar
                    </button>
                  )}
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
