'use client';

// Buscar un estudiante y ver su ficha: datos, acudientes, notas por periodo, asistencia y convivencia.
import { useEffect, useState } from 'react';
import { cambiarGrupo, mensajeDeError, retirarEstudiante } from '@/lib/academico/administracion';
import { leerGrado } from '@/lib/academico/importar';
import { cargarAccesoAcudientes, mensajeFamilia, vincularAcudiente } from '@/lib/academico/familia';
import { cargarEstudiantes, cargarFicha, guardarFicha, tablaDeNotas, type Acudiente, type EstudianteLista, type Ficha } from '@/lib/academico/colegio';
import { nombreGrupo } from '@/lib/academico/notas';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const BOTON = 'min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2';
const CAJA = 'space-y-2 rounded-2xl border border-line bg-surface p-4';
const sinTildes = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export default function EstudiantesPage() {
  const { institucion } = useColegio();
  const [lista, setLista] = useState<EstudianteLista[] | null>(null);
  const [fallo, setFallo] = useState('');
  const [buscar, setBuscar] = useState('');
  const [elegido, setElegido] = useState('');

  useEffect(() => {
    cargarEstudiantes(institucion.id).then(setLista).catch(() => setFallo('No se pudo cargar la lista. Revisa tu conexión.'));
  }, [institucion.id]);

  if (!lista) return <p role="status" className="text-fg-muted">{fallo || 'Cargando…'}</p>;
  const q = sinTildes(buscar.trim());
  const coincidencias = q.length < 2 ? [] : lista.filter((e) => sinTildes(`${e.nombre} ${nombreGrupo(e.grado, e.letra)}`).includes(q)).slice(0, 30);

  return (
    <>
      <h1 className="text-2xl font-bold print:hidden">Estudiantes</h1>
      <label className="block text-sm text-fg-muted print:hidden">
        Buscar por nombre o curso ({lista.length} estudiantes)
        <input className={CAMPO} value={buscar} onChange={(e) => { setBuscar(e.target.value); setElegido(''); }} />
      </label>
      {!elegido && q.length >= 2 && (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface print:hidden">
          {coincidencias.length === 0 && <li className="p-3 text-center text-fg-muted">Nadie coincide.</li>}
          {coincidencias.map((e) => (
            <li key={e.id}>
              <button type="button" className="flex min-h-[44px] w-full items-center gap-3 px-3 text-left hover:bg-surface-2" onClick={() => setElegido(e.id)}>
                <span className="mr-auto">{e.nombre}</span>
                <span className="text-sm text-fg-muted">{nombreGrupo(e.grado, e.letra)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {elegido && <FichaEstudiante key={elegido} id={elegido} />}
    </>
  );
}

function FichaEstudiante({ id }: { id: string }) {
  const { institucion } = useColegio();
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [aviso, setAviso] = useState('');
  const [editando, setEditando] = useState<Pick<Ficha, 'documento' | 'fecha_nacimiento' | 'acudientes'> | null>(null);
  const [curso, setCurso] = useState({ grado: '', grupo: '' });
  const [retirado, setRetirado] = useState(false);
  const [acceso, setAcceso] = useState<Record<string, boolean>>({});
  const [correos, setCorreos] = useState<Record<string, string>>({});
  const gestionaAcceso = institucion.roles.some((r) => r === 'coordinador' || r === 'secretaria');

  useEffect(() => {
    cargarFicha(id).then(setFicha).catch(() => setAviso('No se pudo abrir la ficha.'));
  }, [id]);
  useEffect(() => {
    if (gestionaAcceso) cargarAccesoAcudientes(id).then(setAcceso).catch(() => setAcceso({}));
  }, [id, gestionaAcceso]);

  if (!ficha) return <p role="status" className="text-fg-muted">{aviso || 'Abriendo la ficha…'}</p>;
  const { periodos, filas } = tablaDeNotas(ficha.notas);
  const poner = (i: number, c: Partial<Acudiente>) => editando && setEditando({ ...editando, acudientes: editando.acudientes.map((a, j) => (j === i ? { ...a, ...c } : a)) });

  return (
    <article className="space-y-3">
      <header className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-xl font-bold">{ficha.nombre}</h2>
          <p className="text-sm text-fg-muted">
            {nombreGrupo(ficha.grado, ficha.letra)} · {institucion.nombre}
          </p>
        </div>
        <button type="button" className={`${BOTON} print:hidden`} onClick={() => window.print()}>
          Imprimir
        </button>
      </header>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['Faltas', ficha.asistencia.faltas, 'text-n1'],
          ['Retardos', ficha.asistencia.retardos, 'text-n2'],
          ['Citaciones', ficha.citaciones ?? '—', 'text-cat3'],
          ['Observaciones', ficha.observaciones, 'text-cat4'],
        ].map(([t, v, color]) => (
          <div key={t as string} className="rounded-2xl border border-line bg-surface p-3">
            <p className="text-xs text-fg-muted">{t}</p>
            <p className={`text-2xl font-bold ${color}`}>{v}</p>
          </div>
        ))}
      </div>

      <section className={`${CAJA} overflow-x-auto`}>
        <h3 className="font-bold">Definitivas</h3>
        {filas.length === 0 ? (
          <p className="text-sm text-fg-muted">Todavía no hay notas.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-fg-muted">
                <th scope="col">Asignatura</th>
                {periodos.map((p) => (
                  <th key={p} scope="col" className="text-center">P{p}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.asignatura} className="border-t border-line">
                  <th scope="row" className="py-1 text-left font-normal">{f.asignatura}</th>
                  {periodos.map((p) => (
                    <td key={p} className={`text-center tabular-nums ${f.valores[p] !== undefined && f.valores[p] < institucion.nota_aprobacion ? 'font-bold text-n1' : ''}`}>{f.valores[p] ?? '—'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {ficha.ver_contacto && (
        <section className={CAJA}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto font-bold">Datos y acudientes</h3>
            {ficha.puede_editar && !editando && (
              <button type="button" className={`${BOTON} print:hidden`} onClick={() => setEditando({ documento: ficha.documento, fecha_nacimiento: ficha.fecha_nacimiento, acudientes: ficha.acudientes })}>
                Editar
              </button>
            )}
          </div>
          {!editando ? (
            <>
              <p className="text-sm">
                Documento: {ficha.documento ?? 'sin registrar'} · Nacimiento: {ficha.fecha_nacimiento ?? 'sin registrar'}
              </p>
              {ficha.acudientes.length === 0 && <p className="text-sm text-fg-muted">Sin acudientes registrados.</p>}
              {ficha.acudientes.map((a, i) => (
                <p key={a.id ?? i} className="text-sm">
                  <strong>{a.nombre}</strong> {a.parentesco && `(${a.parentesco})`} {a.principal && <span className="text-cat2">· principal</span>}
                  <span className="block text-fg-muted">
                    {a.telefono} {a.correo && `· ${a.correo}`}
                  </span>
                  {gestionaAcceso && a.id && (
                    <span className="mt-1 flex flex-wrap items-center gap-2 print:hidden">
                      <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${acceso[a.id] ? 'bg-success/15 text-success' : 'bg-surface-2 text-fg-muted'}`}>{acceso[a.id] ? 'Con acceso al portal' : 'Sin acceso al portal'}</span>
                      <input aria-label={`Correo de la cuenta de ${a.nombre}`} className="min-h-[44px] w-64 rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg" placeholder="correo de su cuenta de Stud.ia" value={correos[a.id] ?? ''} onChange={(e) => setCorreos({ ...correos, [a.id as string]: e.target.value })} />
                      <button type="button" className={BOTON} onClick={() => correos[a.id as string]?.includes('@') && void vincularAcudiente(a.id as string, correos[a.id as string]).then(() => { setAcceso({ ...acceso, [a.id as string]: true }); setCorreos({ ...correos, [a.id as string]: '' }); setAviso('Acceso dado.'); }).catch((er) => setAviso(mensajeFamilia(er)))}>Dar acceso</button>
                      {acceso[a.id] && <button type="button" className={BOTON} onClick={() => void vincularAcudiente(a.id as string, '').then(() => { setAcceso({ ...acceso, [a.id as string]: false }); setAviso('Acceso quitado.'); }).catch((er) => setAviso(mensajeFamilia(er)))}>Quitar acceso</button>}
                    </span>
                  )}
                </p>
              ))}
            </>
          ) : (
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (editando.acudientes.some((a) => a.nombre.trim().length < 3)) return setAviso('Cada acudiente necesita nombre.');
                try {
                  await guardarFicha(id, editando);
                  setFicha(await cargarFicha(id));
                  setEditando(null);
                  setAviso('Ficha guardada.');
                } catch {
                  setAviso('No se pudo guardar. Revisa tu conexión.');
                }
              }}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-sm text-fg-muted">
                  Documento
                  <input className={CAMPO} maxLength={30} value={editando.documento ?? ''} onChange={(e) => setEditando({ ...editando, documento: e.target.value })} />
                </label>
                <label className="text-sm text-fg-muted">
                  Fecha de nacimiento
                  <input type="date" className={CAMPO} value={editando.fecha_nacimiento ?? ''} onChange={(e) => setEditando({ ...editando, fecha_nacimiento: e.target.value || null })} />
                </label>
              </div>
              {editando.acudientes.map((a, i) => (
                <fieldset key={a.id ?? `n${i}`} className="grid gap-2 border-t border-line pt-2 sm:grid-cols-2">
                  <legend className="text-sm font-semibold">Acudiente {i + 1}</legend>
                  {(
                    [
                      ['Nombre', 'nombre'],
                      ['Parentesco', 'parentesco'],
                      ['Teléfono', 'telefono'],
                      ['Correo', 'correo'],
                    ] as const
                  ).map(([etiqueta, campo]) => (
                    <label key={campo} className="text-sm text-fg-muted">
                      {etiqueta}
                      <input className={CAMPO} value={a[campo]} onChange={(e) => poner(i, { [campo]: e.target.value })} />
                    </label>
                  ))}
                  <label className="flex min-h-[44px] items-center gap-2 text-sm">
                    <input type="checkbox" className="h-5 w-5" checked={a.principal} onChange={(e) => poner(i, { principal: e.target.checked })} />
                    Principal
                  </label>
                  <button type="button" className={BOTON} onClick={() => setEditando({ ...editando, acudientes: editando.acudientes.filter((_, j) => j !== i) })}>
                    Quitar acudiente
                  </button>
                </fieldset>
              ))}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={BOTON} disabled={editando.acudientes.length >= 8} onClick={() => setEditando({ ...editando, acudientes: [...editando.acudientes, { id: null, nombre: '', parentesco: '', telefono: '', correo: '', principal: false }] })}>
                  Agregar acudiente
                </button>
                <button type="button" className={BOTON} onClick={() => setEditando(null)}>
                  Cancelar
                </button>
                <button type="submit" className="min-h-[44px] rounded-xl bg-primary px-5 text-sm font-bold text-on-primary">
                  Guardar
                </button>
              </div>
            </form>
          )}
        </section>
      )}
      {ficha.puede_editar && !retirado && (
        <section className={`${CAJA} print:hidden`}>
          <h3 className="font-bold">Curso y retiro</h3>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const grado = leerGrado(curso.grado);
              if (grado === null || !/^[A-Za-z]$/.test(curso.grupo.trim())) return setAviso('Escribe el grado y la letra del curso nuevo.');
              try {
                await cambiarGrupo(id, grado, curso.grupo.trim().toUpperCase());
                setFicha(await cargarFicha(id));
                setAviso('Cambió de curso. Sus notas anteriores siguen en el curso donde se registraron.');
              } catch (err) {
                setAviso(mensajeDeError(err));
              }
            }}
          >
            <label className="w-24 text-sm text-fg-muted">
              Grado
              <input className={CAMPO} value={curso.grado} onChange={(e) => setCurso({ ...curso, grado: e.target.value })} />
            </label>
            <label className="w-24 text-sm text-fg-muted">
              Grupo
              <input className={CAMPO} value={curso.grupo} onChange={(e) => setCurso({ ...curso, grupo: e.target.value })} />
            </label>
            <button type="submit" className={BOTON}>
              Cambiar de curso
            </button>
            <button
              type="button"
              className={BOTON}
              onClick={async () => {
                const motivo = window.prompt('Motivo del retiro (queda registrado; sus notas se conservan):');
                if (!motivo) return;
                try {
                  await retirarEstudiante(id, motivo);
                  setRetirado(true);
                  setAviso('Estudiante retirado. Sus notas, asistencia e historia se conservan.');
                } catch (err) {
                  setAviso(mensajeDeError(err));
                }
              }}
            >
              Retirar del colegio
            </button>
          </form>
        </section>
      )}
      <p role="status" className="text-sm text-fg-muted print:hidden">{aviso}</p>
    </article>
  );
}
