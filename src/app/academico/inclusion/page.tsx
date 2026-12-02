'use client';

// Ajustes de inclusion: que se le ajusta a cada estudiante en el aula. Los docentes ven el ajuste, no el motivo; el motivo es solo de orientacion.
import { useCallback, useEffect, useState } from 'react';
import { fechaCorta } from '@/lib/academico/asistencia';
import { categoria } from '@/lib/academico/colores';
import {
  cargarInclusion, crearAjuste, finalizarAjuste, guardarReservada, leerReservada, mensajeInclusion, NOMBRE_TIPO_AJUSTE, TIPOS_AJUSTE,
  type Inclusion, type TipoAjuste,
} from '@/lib/academico/inclusion';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const BOTON = 'min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';

export default function InclusionPage() {
  const { institucion } = useColegio();
  const [datos, setDatos] = useState<Inclusion | null>(null);
  const [aviso, setAviso] = useState('');
  const [fallo, setFallo] = useState('');

  const cargar = useCallback(() => {
    cargarInclusion(institucion.id).then(setDatos).catch(() => setFallo('No se pudo cargar. Revisa tu conexión.'));
  }, [institucion.id]);
  useEffect(cargar, [cargar]);

  if (!datos) return <p role="status" className="text-fg-muted">{fallo || 'Cargando…'}</p>;
  const intentar = async (accion: () => Promise<unknown>, listo: string) => {
    try {
      await accion();
      await cargarInclusion(institucion.id).then(setDatos);
      setAviso(listo);
    } catch (e) {
      setAviso(mensajeInclusion(e));
    }
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Ajustes de inclusión</h1>
      <p className="text-sm text-fg-muted">
        Qué ajustes razonables tiene cada estudiante en el aula. {datos.puede_gestionar ? 'Los ajustes no se editan: si algo cambia, se finaliza y se crea otro, y queda el rastro.' : 'Ves los ajustes de los estudiantes a quienes les das clase; el motivo es reservado.'}
      </p>
      <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>

      {datos.puede_gestionar && <Nuevo datos={datos} onCrear={(id, d) => intentar(() => crearAjuste(id, d), 'Ajuste creado.')} />}

      <section className="space-y-3">
        <h2 className="font-bold text-cat1">Estudiantes con ajustes vigentes ({datos.estudiantes.length})</h2>
        {datos.estudiantes.length === 0 && <p className={`${CAJA} text-sm text-fg-muted`}>No hay ajustes vigentes.</p>}
        {datos.estudiantes.map((e) => (
          <article key={e.id} className={CAJA}>
            <h3 className="font-bold">
              {e.nombre} <span className="text-sm font-normal text-fg-muted">· {e.grado}{e.letra}</span>
            </h3>
            <ul className="space-y-2">
              {e.ajustes.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3 text-sm">
                  <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${categoria(TIPOS_AJUSTE.indexOf(a.tipo)).fondo} ${categoria(TIPOS_AJUSTE.indexOf(a.tipo)).texto}`}>{NOMBRE_TIPO_AJUSTE[a.tipo]}</span>
                  <span className="mr-auto min-w-[12rem]">{a.descripcion}</span>
                  <span className="text-xs text-fg-muted">
                    {a.hasta ? `hasta ${fechaCorta(a.hasta)}` : `desde ${fechaCorta(a.desde)}`}
                    {a.con_familia && ' · acordado con la familia'}
                  </span>
                  {datos.puede_gestionar && (
                    <button type="button" className={BOTON} onClick={() => window.confirm('¿Finalizar este ajuste? Dejará de mostrarse en la planilla.') && void intentar(() => finalizarAjuste(a.id), 'Ajuste finalizado.')}>
                      Finalizar
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {datos.es_orientador && <Reservada estudiante={e.id} onAviso={setAviso} />}
          </article>
        ))}
      </section>
    </>
  );
}

function Nuevo({ datos, onCrear }: { datos: Inclusion; onCrear: (estudiante: string, d: { tipo: TipoAjuste; descripcion: string; desde: string; hasta: string; con_familia: boolean }) => Promise<void> }) {
  const [buscar, setBuscar] = useState('');
  const [estudiante, setEstudiante] = useState('');
  const [f, setF] = useState<{ tipo: TipoAjuste; descripcion: string; desde: string; hasta: string; con_familia: boolean }>({ tipo: 'tiempo', descripcion: '', desde: '', hasta: '', con_familia: false });
  const q = buscar.trim().toLowerCase();
  const opciones = datos.candidatos.filter((c) => !q || c.nombre.toLowerCase().includes(q)).slice(0, 40);

  return (
    <form
      className={CAJA}
      onSubmit={(e) => {
        e.preventDefault();
        if (!estudiante) return;
        void onCrear(estudiante, f).then(() => setF({ ...f, descripcion: '' }));
      }}
    >
      <h2 className="font-bold text-cat2">Nuevo ajuste</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-fg-muted">
          Buscar estudiante
          <input className={CAMPO} value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Apellido o nombre" />
        </label>
        <label className="text-sm text-fg-muted">
          Estudiante {opciones.length === 40 && '(afina la búsqueda)'}
          <select className={CAMPO} required value={estudiante} onChange={(e) => setEstudiante(e.target.value)}>
            <option value="">Elige…</option>
            {opciones.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} · {c.grado}{c.letra}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted">
          Tipo de ajuste
          <select className={CAMPO} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoAjuste })}>
            {TIPOS_AJUSTE.map((t) => (
              <option key={t} value={t}>
                {NOMBRE_TIPO_AJUSTE[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-fg-muted sm:col-span-2">
          Qué se ajusta (sin diagnósticos: eso va en la nota reservada)
          <input className={CAMPO} required minLength={5} maxLength={500} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} placeholder="Ej.: 50 % de tiempo adicional en evaluaciones escritas" />
        </label>
        <label className="text-sm text-fg-muted">
          Desde (vacío = hoy)
          <input type="date" className={CAMPO} value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} />
        </label>
        <label className="text-sm text-fg-muted">
          Hasta (vacío = sin fecha final)
          <input type="date" className={CAMPO} value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} />
        </label>
      </div>
      <label className="flex min-h-[44px] items-center gap-3 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={f.con_familia} onChange={(e) => setF({ ...f, con_familia: e.target.checked })} />
        Acordado con la familia
      </label>
      <button type="submit" className="min-h-[44px] rounded-xl bg-primary px-5 text-sm font-bold text-on-primary">
        Crear ajuste
      </button>
    </form>
  );
}

// Solo orientacion. Abrirla queda registrado; por eso no se carga hasta que se pide.
function Reservada({ estudiante, onAviso }: { estudiante: string; onAviso: (t: string) => void }) {
  const [abierta, setAbierta] = useState(false);
  const [texto, setTexto] = useState('');
  return (
    <div className="border-t border-line pt-3 print:hidden">
      {!abierta ? (
        <button
          type="button"
          className={BOTON}
          onClick={() =>
            void leerReservada(estudiante)
              .then((r) => {
                setTexto(r?.texto ?? '');
                setAbierta(true);
              })
              .catch((e) => onAviso(mensajeInclusion(e)))
          }
        >
          Ver nota reservada (queda registrado)
        </button>
      ) : (
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-cat5">
            Nota reservada · solo orientación
            <textarea className={`${CAMPO} mt-1 min-h-[7rem] py-2 font-normal`} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button type="button" className="min-h-[44px] rounded-xl bg-primary px-4 text-sm font-bold text-on-primary" onClick={() => void guardarReservada(estudiante, texto).then(() => onAviso('Nota reservada guardada.')).catch((e) => onAviso(mensajeInclusion(e)))}>
              Guardar
            </button>
            <button type="button" className={BOTON} onClick={() => { setAbierta(false); setTexto(''); }}>
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
