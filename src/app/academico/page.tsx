'use client';

// Entrada del control academico: identidad del colegio, eleccion de curso, asignatura y periodo, y la planilla.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { cargarContexto, type Contexto, type Institucion } from '@/lib/academico/datos';
import { nombreGrupo } from '@/lib/academico/notas';
import { Planilla } from './Planilla';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-base text-fg';
const RECUERDO = 'studia.academico.eleccion';

interface Eleccion {
  grupo?: string;
  asignatura?: string;
  periodo?: string;
}

export default function ControlAcademicoPage() {
  const [contexto, setContexto] = useState<Contexto | null>(null);
  const [fallo, setFallo] = useState(false);
  const [eleccion, setEleccion] = useState<Eleccion>({});

  useEffect(() => {
    try {
      setEleccion(JSON.parse(localStorage.getItem(RECUERDO) || '{}') as Eleccion);
    } catch {
      // Sin almacenamiento: se empieza por el primer curso.
    }
    cargarContexto().then(setContexto).catch(() => setFallo(true));
  }, []);

  const elegir = (cambio: Eleccion) => {
    const nueva = { ...eleccion, ...cambio };
    setEleccion(nueva);
    try {
      localStorage.setItem(RECUERDO, JSON.stringify(nueva));
    } catch {
      // Solo es una comodidad.
    }
  };

  const institucion = contexto?.instituciones[0];

  return (
    <div className="theme-scope min-h-dvh bg-bg text-fg">
      <Encabezado institucion={institucion} />
      <main className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
        {fallo && <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">No se pudo abrir el control académico. Revisa tu conexión e intenta de nuevo.</p>}
        {!fallo && !contexto && <p role="status" className="text-fg-muted">Cargando…</p>}
        {contexto && !institucion && (
          <p className="rounded-xl border border-line bg-surface p-6 text-center">Tu cuenta todavía no pertenece a ningún colegio en el control académico. Pídele acceso a la coordinación.</p>
        )}
        {contexto && institucion && <Selector usuario={contexto.usuario} institucion={institucion} eleccion={eleccion} elegir={elegir} />}
      </main>
    </div>
  );
}

function Encabezado({ institucion }: { institucion?: Institucion }) {
  return (
    <header className="border-b border-line bg-surface" style={institucion?.color ? { borderTop: `4px solid ${institucion.color}` } : undefined}>
      {institucion?.foto_url && (
        // Foto del colegio, cuando la haya.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={institucion.foto_url} alt="" className="h-32 w-full object-cover sm:h-40" />
      )}
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
        {institucion?.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={institucion.logo_url} alt={`Escudo de ${institucion.nombre}`} className="h-12 w-12 rounded-xl object-contain" />
        ) : (
          <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-xl border border-dashed border-line-strong text-lg font-bold text-fg-muted">
            {institucion?.nombre.charAt(0) ?? 'S'}
          </span>
        )}
        <div className="mr-auto min-w-0">
          <h1 className="text-lg font-bold leading-tight">{institucion?.nombre ?? 'Control académico'}</h1>
          <p className="text-xs text-fg-muted">{institucion ? `Control académico · ${institucion.anio}` : 'Stud.ia'}</p>
        </div>
        <ThemeToggle />
        <Link href="/teacher/dashboard" className="inline-flex min-h-[44px] items-center rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2">
          Ir a aprendizaje
        </Link>
      </div>
      {institucion?.es_demo && <p className="bg-accent/15 px-4 py-1 text-center text-xs text-fg">Colegio de demostración: todos los nombres y las notas son inventados.</p>}
    </header>
  );
}

function Selector({ usuario, institucion, eleccion, elegir }: { usuario: string; institucion: Institucion; eleccion: Eleccion; elegir: (c: Eleccion) => void }) {
  if (institucion.asignaciones.length === 0) {
    return <p className="rounded-xl border border-line bg-surface p-6 text-center">Todavía no tienes cursos asignados.</p>;
  }
  const grupos = [...new Set(institucion.asignaciones.map((a) => nombreGrupo(a.grado, a.letra)))];
  const grupo = eleccion.grupo && grupos.includes(eleccion.grupo) ? eleccion.grupo : grupos[0];
  const delGrupo = institucion.asignaciones.filter((a) => nombreGrupo(a.grado, a.letra) === grupo);
  const asignacion = delGrupo.find((a) => a.asignatura === eleccion.asignatura) ?? delGrupo[0];
  const periodo = institucion.periodos.find((p) => p.id === eleccion.periodo) ?? institucion.periodos.find((p) => !p.cerrado) ?? institucion.periodos[0];

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm text-fg-muted">
          Curso
          <select className={CAMPO} value={grupo} onChange={(e) => elegir({ grupo: e.target.value })}>
            {grupos.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          Asignatura
          <select className={CAMPO} value={asignacion.asignatura} onChange={(e) => elegir({ asignatura: e.target.value })}>
            {delGrupo.map((a) => (
              <option key={a.id}>{a.asignatura}</option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          Periodo
          <select className={CAMPO} value={periodo.id} onChange={(e) => elegir({ periodo: e.target.value })}>
            {institucion.periodos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
                {p.cerrado ? ' (cerrado)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {asignacion.docente && <p className="text-sm text-fg-muted">Docente: {asignacion.docente}</p>}
      <Planilla key={`${asignacion.id}.${periodo.id}`} usuario={usuario} institucion={institucion} asignacion={asignacion.id} periodo={periodo.id} />
    </>
  );
}
