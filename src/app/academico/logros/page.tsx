'use client';

// Logros del periodo y observaciones para el boletin de un curso y asignatura.
import { useCallback, useEffect, useState } from 'react';
import { cargarLogros, guardarLogro, marcarLogro, observarBoletin, type PlanillaLogros } from '@/lib/academico/boletin';
import { Selectores, useEleccion } from '../Eleccion';
import { useColegio } from '../Marco';

const CAMPO = 'w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-base text-fg';
const BOTON = 'min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2';

export default function LogrosPage() {
  const { institucion } = useColegio();
  const eleccion = useEleccion(institucion);
  const { asignacion, periodo } = eleccion;
  if (!asignacion || !periodo) return <p className="rounded-xl border border-line bg-surface p-6 text-center">Todavía no tienes cursos asignados.</p>;
  return (
    <>
      <h1 className="text-2xl font-bold">Logros y observaciones</h1>
      <Selectores eleccion={eleccion} />
      <Contenido key={`${asignacion.id}.${periodo.id}`} asignacion={asignacion.id} periodo={periodo.id} />
    </>
  );
}

function Contenido({ asignacion, periodo }: { asignacion: string; periodo: string }) {
  const [datos, setDatos] = useState<PlanillaLogros | null>(null);
  const [aviso, setAviso] = useState('');
  const [nuevo, setNuevo] = useState('');

  const cargar = useCallback(async () => {
    try {
      setDatos(await cargarLogros(asignacion, periodo));
    } catch {
      setAviso('No se pudo cargar. Revisa tu conexión.');
    }
  }, [asignacion, periodo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!datos) return <p role="status" className="text-fg-muted">{aviso || 'Cargando…'}</p>;
  const editable = datos.puede_editar;

  const hacer = async (accion: () => Promise<unknown>, listo = 'Guardado.') => {
    setAviso('Guardando…');
    try {
      await accion();
      await cargar();
      setAviso(listo);
    } catch {
      await cargar();
      setAviso('No se pudo guardar. Revisa tu conexión e intenta de nuevo.');
    }
  };

  return (
    <div className="space-y-4">
      {!editable && <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm">Solo consulta: el periodo está cerrado o no es tu asignatura.</p>}
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>

      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-bold">Logros del periodo</h2>
        <p className="text-xs text-fg-muted">Se comparten entre los cursos de este grado y asignatura.</p>
        {datos.logros.length === 0 && <p className="text-sm text-fg-muted">Todavía no hay logros.</p>}
        <ol className="space-y-2">
          {datos.logros.map((l, i) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-cat2/15 px-2 py-1 text-sm font-bold text-cat2">L{i + 1}</span>
              <span className="mr-auto min-w-[12rem] flex-1 text-sm">{l.texto}</span>
              {editable && (
                <>
                  <button type="button" className={BOTON} onClick={() => void hacer(() => marcarLogro(asignacion, l.id, datos.estudiantes.map((e) => e.id), true), 'Marcado a todo el curso.')}>
                    A todos
                  </button>
                  <button type="button" className={BOTON} onClick={() => window.confirm('¿Quitar este logro del periodo para todos los cursos del grado?') && void hacer(() => guardarLogro(asignacion, periodo, null, l.id), 'Logro quitado.')}>
                    Quitar
                  </button>
                </>
              )}
            </li>
          ))}
        </ol>
        {editable && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (nuevo.trim().length < 3) return setAviso('Escribe el logro.');
              void hacer(async () => {
                await guardarLogro(asignacion, periodo, nuevo);
                setNuevo('');
              }, 'Logro agregado.');
            }}
          >
            <label className="min-w-[14rem] flex-1 text-sm text-fg-muted">
              Nuevo logro
              <textarea className={CAMPO} rows={2} maxLength={500} value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
            </label>
            <button type="submit" className="min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary">
              Agregar
            </button>
          </form>
        )}
      </section>

      <ul className="space-y-2">
        {datos.estudiantes.map((e, i) => (
          <li key={e.id} className="rounded-2xl border border-line bg-surface p-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto">
                <span className="mr-2 text-xs text-fg-muted">{i + 1}</span>
                {e.nombre}
              </p>
              {datos.logros.map((l, j) => {
                const puesto = e.logros.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={puesto}
                    title={l.texto}
                    aria-label={`Logro ${j + 1} para ${e.nombre}`}
                    disabled={!editable}
                    onClick={() => void hacer(() => marcarLogro(asignacion, l.id, [e.id], !puesto))}
                    className={`min-h-[44px] min-w-[44px] rounded-xl border text-sm font-bold ${puesto ? 'border-cat2 bg-cat2/15 text-cat2' : 'border-line text-fg-muted'}`}
                  >
                    L{j + 1}
                  </button>
                );
              })}
            </div>
            <input
              className={`${CAMPO} mt-2 min-h-[44px] text-sm`}
              defaultValue={e.observacion}
              readOnly={!editable}
              maxLength={600}
              aria-label={`Observación de ${e.nombre}`}
              placeholder="Observación para el boletín"
              onBlur={(ev) => {
                const texto = ev.target.value.trim();
                if (editable && texto !== e.observacion) void hacer(() => observarBoletin(asignacion, periodo, e.id, texto), 'Observación guardada.');
              }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
