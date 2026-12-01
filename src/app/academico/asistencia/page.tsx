'use client';

// Tomar lista de una clase: todos presentes de entrada y se marcan las excepciones. Si no hay internet, la lista queda en el equipo.
import { useCallback, useEffect, useRef, useState } from 'react';
import { cargarLista, contar, ESTADOS, guardarLista, hoyColombia, type EstadoAsistencia, type ListaClase } from '@/lib/academico/asistencia';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-base text-fg';
const TONO: Record<EstadoAsistencia, string> = {
  asistio: 'bg-n4/15 text-n4 border-n4',
  falto: 'bg-n1/15 text-n1 border-n1',
  retardo: 'bg-n2/15 text-n2 border-n2',
  evasion: 'bg-cat4/15 text-cat4 border-cat4',
};

export default function AsistenciaPage() {
  const { usuario, institucion } = useColegio();
  const grupos = Array.from(new Set(institucion.asignaciones.map((a) => nombreGrupo(a.grado, a.letra))));
  const [grupo, setGrupo] = useState(grupos[0] ?? '');
  const [asignatura, setAsignatura] = useState('');
  const [fecha, setFecha] = useState(() => hoyColombia());
  const [hora, setHora] = useState(1);
  const delGrupo = institucion.asignaciones.filter((a) => nombreGrupo(a.grado, a.letra) === grupo);
  const asignacion = delGrupo.find((a) => a.asignatura === asignatura) ?? delGrupo[0];

  if (!asignacion) return <p className="rounded-xl border border-line bg-surface p-6 text-center">Todavía no tienes cursos asignados.</p>;

  return (
    <>
      <h1 className="text-2xl font-bold">Asistencia</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="text-sm text-fg-muted">
          Curso
          <select className={CAMPO} value={grupo} onChange={(e) => setGrupo(e.target.value)}>
            {grupos.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          Asignatura
          <select className={CAMPO} value={asignacion.asignatura} onChange={(e) => setAsignatura(e.target.value)}>
            {delGrupo.map((a) => (
              <option key={a.id}>{a.asignatura}</option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          Fecha
          <input type="date" className={CAMPO} value={fecha} max={hoyColombia()} onChange={(e) => e.target.value && setFecha(e.target.value)} />
        </label>
        <label className="text-sm text-fg-muted">
          Hora de clase
          <select className={CAMPO} value={hora} onChange={(e) => setHora(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((h) => (
              <option key={h} value={h}>
                {h}.ª hora
              </option>
            ))}
          </select>
        </label>
      </div>
      <Lista key={`${asignacion.id}.${fecha}.${hora}`} usuario={usuario} asignacion={asignacion.id} fecha={fecha} hora={hora} />
    </>
  );
}

type Marcas = Record<string, EstadoAsistencia>;

function Lista({ usuario, asignacion, fecha, hora }: { usuario: string; asignacion: string; fecha: string; hora: number }) {
  const llave = `studia.academico.lista.${usuario}.${asignacion}.${fecha}.${hora}`;
  const [lista, setLista] = useState<ListaClase | null>(null);
  const [marcas, setMarcas] = useState<Marcas>({});
  const [sinGuardar, setSinGuardar] = useState(false);
  const [estado, setEstado] = useState<'' | 'guardando' | 'guardada' | 'sin_conexion' | 'conflicto' | 'sin_permiso'>('');
  const [fallo, setFallo] = useState('');
  const version = useRef(0);

  const borrador = useCallback(
    (valor: { marcas: Marcas; version: number } | null) => {
      try {
        if (valor) localStorage.setItem(llave, JSON.stringify(valor));
        else localStorage.removeItem(llave);
      } catch {
        // Sin almacenamiento: lo no guardado vive mientras la pagina este abierta.
      }
    },
    [llave]
  );

  const cargar = useCallback(
    async (conservar: boolean) => {
      try {
        const datos = await cargarLista(asignacion, fecha, hora);
        let pendiente: { marcas: Marcas; version: number } | null = null;
        try {
          pendiente = conservar ? JSON.parse(localStorage.getItem(llave) || 'null') : null;
        } catch {
          pendiente = null;
        }
        const base = Object.fromEntries(datos.estudiantes.map((e) => [e.id, e.estado ?? 'asistio'])) as Marcas;
        setLista(datos);
        setMarcas({ ...base, ...(pendiente?.marcas ?? {}) });
        version.current = pendiente?.version ?? datos.version;
        setSinGuardar(Boolean(pendiente));
        setFallo('');
      } catch (e) {
        setFallo((e as { code?: string }).code === '42501' ? 'No tienes permiso para ver esta lista.' : 'No se pudo cargar la lista. Revisa tu conexión.');
      }
    },
    [asignacion, fecha, hora, llave]
  );

  useEffect(() => {
    void cargar(true);
  }, [cargar]);

  const guardar = async () => {
    if (!lista) return;
    setEstado('guardando');
    try {
      const nueva = await guardarLista(asignacion, fecha, hora, lista.estudiantes.map((e) => ({ estudiante: e.id, estado: marcas[e.id] })), version.current);
      version.current = nueva;
      borrador(null);
      setSinGuardar(false);
      setLista({ ...lista, version: nueva });
      setEstado('guardada');
    } catch (e) {
      const codigo = (e as { code?: string }).code;
      setEstado(codigo === '40001' ? 'conflicto' : codigo === '42501' ? 'sin_permiso' : 'sin_conexion');
      if (codigo !== '40001' && codigo !== '42501') borrador({ marcas, version: version.current });
    }
  };

  // Al volver el internet se reintenta lo que quedo en el equipo.
  const reintentar = useRef(guardar);
  reintentar.current = guardar;
  useEffect(() => {
    if (estado !== 'sin_conexion') return;
    const alVolver = () => void reintentar.current();
    window.addEventListener('online', alVolver);
    return () => window.removeEventListener('online', alVolver);
  }, [estado]);

  if (fallo) return <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">{fallo}</p>;
  if (!lista) return <p role="status" className="text-fg-muted">Cargando la lista…</p>;

  const total = contar(lista.estudiantes.map((e) => marcas[e.id]));
  const editable = lista.puede_editar;

  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">
        {lista.version === 0 ? 'Esta clase todavía no tiene lista. Todos aparecen presentes: marca las excepciones y guarda.' : `Lista ya tomada${lista.tomada_en ? ` el ${new Date(lista.tomada_en).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}. Puedes corregirla.`}
      </p>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {lista.estudiantes.map((e, i) => (
          <li key={e.id} className="flex flex-wrap items-center gap-2 p-2 sm:px-4">
            <span className="mr-auto min-w-[10rem]">
              <span className="mr-2 text-xs text-fg-muted">{i + 1}</span>
              {e.nombre}
              {e.abiertas > 0 && <span className="ml-2 rounded bg-n2/15 px-1.5 text-xs text-n2" title="Novedades sin justificar en esta clase">{e.abiertas} sin justificar</span>}
              {e.justificacion && <span className="ml-2 text-xs text-fg-muted">justificada: {e.justificacion}</span>}
            </span>
            <span role="radiogroup" aria-label={`Asistencia de ${e.nombre}`} className="flex gap-1">
              {ESTADOS.map((s) => {
                const activo = marcas[e.id] === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={activo}
                    aria-label={s.nombre}
                    title={s.nombre}
                    disabled={!editable}
                    onClick={() => {
                      setMarcas((m) => ({ ...m, [e.id]: s.id }));
                      setSinGuardar(true);
                      setEstado('');
                    }}
                    className={`min-h-[44px] min-w-[44px] rounded-xl border text-sm font-bold sm:min-w-[5.5rem] ${activo ? TONO[s.id] : 'border-line text-fg-muted hover:bg-surface-2'}`}
                  >
                    <span className="sm:hidden">{s.corto}</span>
                    <span className="hidden sm:inline">{s.nombre}</span>
                  </button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-card">
        <p className="mr-auto text-sm">
          <span className="text-n4">Presentes: {total.asistio}</span> · <span className="text-n1">Faltas: {total.falto}</span> · <span className="text-n2">Retardos: {total.retardo}</span> · <span className="text-cat4">Evasiones: {total.evasion}</span>
        </p>
        <p role="status" className="text-sm text-fg-muted">
          {estado === 'guardando' && 'Guardando…'}
          {estado === 'guardada' && 'Lista guardada.'}
          {estado === 'sin_conexion' && 'Sin conexión: la lista quedó en este equipo y se enviará al volver.'}
          {estado === 'sin_permiso' && 'No tienes permiso para guardar esta lista.'}
          {estado === '' && sinGuardar && 'Hay cambios sin guardar.'}
        </p>
        {estado === 'conflicto' && (
          <p role="alert" className="text-sm text-danger">
            Otra persona guardó esta lista mientras la marcabas.{' '}
            <button type="button" className="min-h-[44px] underline" onClick={() => { borrador(null); setEstado(''); void cargar(false); }}>
              Ver la suya
            </button>
          </p>
        )}
        {editable && (
          <button type="button" disabled={estado === 'guardando'} onClick={() => void guardar()} className="min-h-[44px] rounded-xl bg-primary px-6 text-sm font-bold text-on-primary disabled:opacity-60">
            Guardar lista
          </button>
        )}
      </div>
    </div>
  );
}
