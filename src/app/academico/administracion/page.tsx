'use client';

// Administracion del colegio: importar estudiantes desde Excel, crear estudiantes y docentes, asignaturas y accesos.
import { useCallback, useEffect, useState } from 'react';
import {
  cargarAccesos,
  crearDocente,
  crearEstudiante,
  darRol,
  guardarAsignatura,
  importarEstudiantes,
  mensajeDeError,
  NOMBRE_ROL,
  quitarRol,
  vincularDocente,
  type Accesos,
} from '@/lib/academico/administracion';
import { leerGrado, leerHoja, PLANTILLA, resumenPorCurso, type ResultadoLectura } from '@/lib/academico/importar';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const BOTON = 'min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2';
const PRINCIPAL = 'min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-60';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';

export default function AdministracionPage() {
  const { institucion } = useColegio();
  const esCoordinacion = institucion.roles.includes('coordinador');
  const [aviso, setAviso] = useState('');
  const decir = (t: string) => setAviso(t);
  const intentar = async (accion: () => Promise<unknown>, listo: string, despues?: () => Promise<void> | void) => {
    setAviso('Guardando…');
    try {
      await accion();
      await despues?.();
      setAviso(listo);
    } catch (e) {
      setAviso(mensajeDeError(e));
    }
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Administración</h1>
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>
      <Importar institucion={institucion.id} intentar={intentar} decir={decir} />
      <NuevoEstudiante institucion={institucion.id} intentar={intentar} />
      {esCoordinacion && <Personas institucion={institucion.id} intentar={intentar} />}
    </>
  );
}

type Intentar = (accion: () => Promise<unknown>, listo: string, despues?: () => Promise<void> | void) => Promise<void>;

function Importar({ institucion, intentar, decir }: { institucion: string; intentar: Intentar; decir: (t: string) => void }) {
  const [texto, setTexto] = useState('');
  const [lectura, setLectura] = useState<ResultadoLectura | null>(null);

  const leerArchivo = async (archivo: File | undefined) => {
    if (!archivo) return;
    if (!/\.(csv|txt|tsv)$/i.test(archivo.name)) return decir('Guarda la hoja como CSV desde Excel («Guardar como» → CSV), o copia las celdas y pégalas aquí.');
    const contenido = await archivo.text();
    setTexto(contenido);
    setLectura(leerHoja(contenido));
  };

  const descargar = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + PLANTILLA], { type: 'text/csv;charset=utf-8' }));
    a.download = 'plantilla-estudiantes.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className={CAJA}>
      <h2 className="font-bold text-cat1">Importar estudiantes desde Excel</h2>
      <p className="text-sm text-fg-muted">Columnas: Grado, Grupo, Apellidos, Nombres (obligatorias) y Documento, Fecha de nacimiento, Acudiente, Parentesco, Telefono, Correo. Los cursos que no existan se crean con todas las asignaturas.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BOTON} onClick={descargar}>
          Descargar plantilla
        </button>
        <label className={`${BOTON} inline-flex cursor-pointer items-center`}>
          Subir CSV
          <input type="file" accept=".csv,.tsv,.txt" className="sr-only" onChange={(e) => void leerArchivo(e.target.files?.[0])} />
        </label>
      </div>
      <label className="block text-sm text-fg-muted">
        O pega aquí las celdas copiadas de Excel (con el encabezado)
        <textarea className={CAMPO} rows={5} value={texto} onChange={(e) => { setTexto(e.target.value); setLectura(e.target.value.trim() ? leerHoja(e.target.value) : null); }} />
      </label>
      {lectura && (
        <div className="space-y-2 text-sm">
          {lectura.errores.length > 0 && (
            <div role="alert" className="rounded-xl border border-n1 p-3">
              <p className="font-semibold text-n1">{lectura.errores.length} filas con problemas (no se carga nada hasta corregirlas):</p>
              <ul className="mt-1 list-disc pl-5">
                {lectura.errores.slice(0, 15).map((e) => (
                  <li key={e.fila}>Fila {e.fila}: {e.motivo}</li>
                ))}
              </ul>
              {lectura.errores.length > 15 && <p>… y {lectura.errores.length - 15} más.</p>}
            </div>
          )}
          {lectura.ignoradas.length > 0 && <p className="text-fg-muted">Columnas que no se usan: {lectura.ignoradas.join(', ')}.</p>}
          {lectura.errores.length === 0 && lectura.filas.length > 0 && (
            <>
              <p>
                Listos <strong>{lectura.filas.length}</strong> estudiantes: {resumenPorCurso(lectura.filas).map((c) => `${c.curso} (${c.n})`).join(', ')}.
              </p>
              <button
                type="button"
                className={PRINCIPAL}
                onClick={() =>
                  void intentar(
                    async () => {
                      const r = await importarEstudiantes(institucion, lectura.filas);
                      decir(`Se crearon ${r.creados} estudiantes.${r.omitidos.length ? ` Se omitieron ${r.omitidos.length} por documento ya registrado (filas ${r.omitidos.map((o) => o.fila + 1).join(', ')}).` : ''}`);
                      setTexto('');
                      setLectura(null);
                    },
                    'Importación terminada.'
                  )
                }
              >
                Importar {lectura.filas.length} estudiantes
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function NuevoEstudiante({ institucion, intentar }: { institucion: string; intentar: Intentar }) {
  const [d, setD] = useState({ grado: '', grupo: '', apellidos: '', nombres: '', documento: '' });
  const campo = (etiqueta: string, k: keyof typeof d, corto = false) => (
    <label className={`text-sm text-fg-muted ${corto ? 'w-24' : ''}`}>
      {etiqueta}
      <input className={CAMPO} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} />
    </label>
  );
  return (
    <section className={CAJA}>
      <h2 className="font-bold text-cat2">Nuevo estudiante</h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const grado = leerGrado(d.grado);
          if (grado === null || !/^[A-Za-z]$/.test(d.grupo.trim()) || d.nombres.trim().length < 2 || d.apellidos.trim().length < 2) return;
          void intentar(() => crearEstudiante(institucion, grado, d.grupo.trim().toUpperCase(), { nombres: d.nombres, apellidos: d.apellidos, documento: d.documento }), 'Estudiante creado.', () => setD({ grado: d.grado, grupo: d.grupo, apellidos: '', nombres: '', documento: '' }));
        }}
      >
        {campo('Grado', 'grado', true)}
        {campo('Grupo', 'grupo', true)}
        {campo('Apellidos', 'apellidos')}
        {campo('Nombres', 'nombres')}
        {campo('Documento (opcional)', 'documento')}
        <button type="submit" className={PRINCIPAL}>
          Crear
        </button>
      </form>
      <p className="text-xs text-fg-muted">Fecha de nacimiento y acudientes se completan en la ficha del estudiante.</p>
    </section>
  );
}

function Personas({ institucion, intentar }: { institucion: string; intentar: Intentar }) {
  const [a, setA] = useState<Accesos | null>(null);
  const [fallo, setFallo] = useState(false);
  const [docente, setDocente] = useState({ nombres: '', apellidos: '' });
  const [vinculo, setVinculo] = useState<Record<string, string>>({});
  const [rol, setRol] = useState({ correo: '', rol: 'secretaria' });
  const [asignatura, setAsignatura] = useState('');

  const cargar = useCallback(async () => {
    try {
      setA(await cargarAccesos(institucion));
    } catch {
      setFallo(true);
    }
  }, [institucion]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (fallo) return <p role="alert" className="rounded-xl border border-line bg-surface p-4">No se pudieron cargar los docentes y accesos.</p>;
  if (!a) return <p role="status" className="text-fg-muted">Cargando docentes y accesos…</p>;

  return (
    <>
      <section className={CAJA}>
        <h2 className="font-bold text-cat3">Docentes</h2>
        <p className="text-sm text-fg-muted">Un docente puede existir sin cuenta (para asignarle cursos). Para que entre, vincula el correo de su cuenta de Stud.ia.</p>
        <ul className="divide-y divide-line">
          {a.docentes.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="mr-auto">
                {d.nombre} <span className="text-xs text-fg-muted">{d.cursos} cursos</span>
              </span>
              {d.con_cuenta ? (
                <span className="text-xs text-n4">con cuenta</span>
              ) : (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (vinculo[d.id]?.includes('@')) void intentar(() => vincularDocente(d.id, vinculo[d.id]), 'Cuenta vinculada.', cargar);
                  }}
                >
                  <input aria-label={`Correo de ${d.nombre}`} className={`${CAMPO} w-56`} placeholder="correo de su cuenta" value={vinculo[d.id] ?? ''} onChange={(e) => setVinculo({ ...vinculo, [d.id]: e.target.value })} />
                  <button type="submit" className={BOTON}>
                    Vincular
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
        <form
          className="flex flex-wrap items-end gap-3 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (docente.nombres.trim().length >= 2 && docente.apellidos.trim().length >= 2) void intentar(() => crearDocente(institucion, docente.nombres, docente.apellidos), 'Docente creado.', async () => { setDocente({ nombres: '', apellidos: '' }); await cargar(); });
          }}
        >
          <label className="text-sm text-fg-muted">
            Nombres
            <input className={CAMPO} value={docente.nombres} onChange={(e) => setDocente({ ...docente, nombres: e.target.value })} />
          </label>
          <label className="text-sm text-fg-muted">
            Apellidos
            <input className={CAMPO} value={docente.apellidos} onChange={(e) => setDocente({ ...docente, apellidos: e.target.value })} />
          </label>
          <button type="submit" className={PRINCIPAL}>
            Crear docente
          </button>
        </form>
      </section>

      <section className={CAJA}>
        <h2 className="font-bold text-cat4">Quién puede entrar y con qué rol</h2>
        <ul className="divide-y divide-line">
          {a.miembros.map((m) => (
            <li key={`${m.usuario}.${m.rol}`} className="flex flex-wrap items-center gap-2 py-2">
              <span className="mr-auto">
                {m.nombre ?? 'Sin nombre'} <span className="text-xs text-fg-muted">{m.correo}</span>
              </span>
              <span className="rounded-lg bg-cat4/15 px-2 py-1 text-xs font-bold text-cat4">{NOMBRE_ROL[m.rol] ?? m.rol}</span>
              <button type="button" className={BOTON} onClick={() => window.confirm(`¿Quitar el rol de ${NOMBRE_ROL[m.rol] ?? m.rol} a ${m.nombre ?? 'esta persona'}?`) && void intentar(() => quitarRol(institucion, m.usuario, m.rol), 'Rol quitado.', cargar)}>
                Quitar
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex flex-wrap items-end gap-3 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (rol.correo.includes('@')) void intentar(() => darRol(institucion, rol.correo, rol.rol), 'Rol asignado.', async () => { setRol({ ...rol, correo: '' }); await cargar(); });
          }}
        >
          <label className="text-sm text-fg-muted">
            Correo de una cuenta de profesor
            <input className={CAMPO} value={rol.correo} onChange={(e) => setRol({ ...rol, correo: e.target.value })} />
          </label>
          <label className="text-sm text-fg-muted">
            Rol
            <select className={CAMPO} value={rol.rol} onChange={(e) => setRol({ ...rol, rol: e.target.value })}>
              {['rector', 'coordinador', 'secretaria', 'orientador'].map((r) => (
                <option key={r} value={r}>
                  {NOMBRE_ROL[r]}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={PRINCIPAL}>
            Dar rol
          </button>
        </form>
        <p className="text-xs text-fg-muted">No se crean cuentas ni contraseñas aquí: la persona debe tener ya su cuenta de profesor en Stud.ia.</p>
      </section>

      <section className={CAJA}>
        <h2 className="font-bold text-cat5">Asignaturas</h2>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (asignatura.trim().length >= 3) void intentar(() => guardarAsignatura(institucion, asignatura), 'Asignatura agregada a todos los cursos.', () => setAsignatura(''));
          }}
        >
          <label className="text-sm text-fg-muted">
            Nueva asignatura
            <input className={CAMPO} value={asignatura} onChange={(e) => setAsignatura(e.target.value)} />
          </label>
          <button type="submit" className={PRINCIPAL}>
            Agregar
          </button>
        </form>
      </section>
    </>
  );
}
