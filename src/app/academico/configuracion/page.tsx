'use client';

// Ajustes del colegio: identidad, reglas de aprobacion, niveles, componentes, periodos y plazos.
import { useEffect, useState } from 'react';
import { ajustarNiveles, cargarAjustes, guardarAjustes, problemas, type Ajustes } from '@/lib/academico/ajustes';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg disabled:opacity-60';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';

export default function ConfiguracionPage() {
  const { institucion } = useColegio();
  const [a, setA] = useState<Ajustes | null>(null);
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    cargarAjustes(institucion.id)
      .then(setA)
      .catch((e: { code?: string }) => setAviso(e.code === '42501' ? 'La configuración la ven rectoría y coordinación.' : 'No se pudo cargar. Revisa tu conexión.'));
  }, [institucion.id]);

  if (!a) return <p role="status" className="rounded-xl border border-line bg-surface p-4">{aviso || 'Cargando…'}</p>;

  const escala = { min: institucion.escala_min, max: institucion.escala_max };
  const lista = problemas(a, escala);
  const poner = (cambio: Partial<Ajustes>) => { setA(ajustarNiveles({ ...a, ...cambio }, escala.min)); setAviso(''); };
  const fija = !a.puede_editar;

  const numero = (etiqueta: string, valor: number, onCambiar: (n: number) => void, ayuda?: string) => (
    <label className="text-sm text-fg-muted">
      <span className="block">{etiqueta}</span>
      <input type="number" className={CAMPO} disabled={fija} value={Number.isNaN(valor) ? '' : valor} onChange={(e) => onCambiar(e.target.value === '' ? NaN : Number(e.target.value))} />
      {ayuda && <span className="mt-1 block text-xs">{ayuda}</span>}
    </label>
  );
  const texto = (etiqueta: string, valor: string, onCambiar: (t: string) => void, extra?: { tipo?: string; ejemplo?: string }) => (
    <label className="text-sm text-fg-muted">
      <span className="block">{etiqueta}</span>
      <input type={extra?.tipo ?? 'text'} className={CAMPO} disabled={fija} placeholder={extra?.ejemplo} value={valor} onChange={(e) => onCambiar(e.target.value)} />
    </label>
  );

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (lista.length > 0) return;
        if (!window.confirm('Los cambios de nota de aprobación y porcentajes afectan de inmediato los periodos abiertos. Los periodos cerrados conservan sus definitivas. Cerrar un periodo las guarda; reabrirlo las vuelve a calcular. ¿Guardar?')) return;
        setOcupado(true);
        try {
          await guardarAjustes(institucion.id, a);
          window.location.reload(); // el resto del modulo lee estas reglas al abrir
        } catch {
          setAviso('No se pudo guardar. Revisa los datos y tu conexión.');
          setOcupado(false);
        }
      }}
    >
      <h1 className="text-2xl font-bold">Configuración</h1>
      {fija && <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm">Solo consulta: los cambios los hace coordinación.</p>}

      <fieldset className={CAJA}>
        <legend className="px-1 font-bold text-cat1">Identidad del colegio</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {texto('Nombre', a.nombre, (nombre) => poner({ nombre }))}
          {texto('Lema', a.lema, (lema) => poner({ lema }))}
          {texto('Dirección del escudo (https)', a.logo_url ?? '', (v) => poner({ logo_url: v.trim() || null }), { ejemplo: 'https://…/escudo.png' })}
          {texto('Dirección de la foto de portada (https)', a.foto_url ?? '', (v) => poner({ foto_url: v.trim() || null }), { ejemplo: 'https://…/foto.jpg' })}
          <label className="text-sm text-fg-muted">
            <span className="block">Color del colegio</span>
            <span className="flex items-center gap-2">
              <input type="color" className="h-11 w-16 rounded-xl border border-line" disabled={fija} value={a.color ?? '#6c5ce7'} onChange={(e) => poner({ color: e.target.value })} />
              {a.color && !fija && (
                <button type="button" className="min-h-[44px] underline" onClick={() => poner({ color: null })}>
                  Quitar
                </button>
              )}
            </span>
          </label>
        </div>
        <p className="text-xs text-fg-muted">Las fotos donde aparezcan estudiantes necesitan autorización de sus acudientes.</p>
      </fieldset>

      <fieldset className={CAJA}>
        <legend className="px-1 font-bold text-cat2">Reglas de aprobación</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {numero('Nota para aprobar', a.nota_aprobacion, (nota_aprobacion) => poner({ nota_aprobacion }), `Escala de ${escala.min} a ${escala.max}`)}
          {numero('Máximo al recuperar', a.recuperacion_maxima, (recuperacion_maxima) => poner({ recuperacion_maxima }))}
          {numero('Asignaturas que se pueden perder y pasar el año', a.max_reprobadas, (max_reprobadas) => poner({ max_reprobadas }))}
          {numero('Novedades de asistencia para citar', a.umbral_citacion, (umbral_citacion) => poner({ umbral_citacion }))}
        </div>
      </fieldset>

      <fieldset className={CAJA}>
        <legend className="px-1 font-bold text-cat3">Niveles de desempeño</legend>
        {a.niveles.map((n, i) => (
          <div key={n.orden} className="grid grid-cols-[1fr_5rem_6rem] gap-2">
            {texto('Nombre', n.nombre, (nombre) => poner({ niveles: a.niveles.map((x) => (x.orden === n.orden ? { ...x, nombre } : x)) }))}
            {texto('Sigla', n.sigla, (sigla) => poner({ niveles: a.niveles.map((x) => (x.orden === n.orden ? { ...x, sigla } : x)) }))}
            <label className="text-sm text-fg-muted">
              <span className="block">Desde</span>
              <input type="number" className={CAMPO} disabled={fija || i < 2} value={Number.isNaN(n.desde) ? '' : n.desde} onChange={(e) => poner({ niveles: a.niveles.map((x) => (x.orden === n.orden ? { ...x, desde: Number(e.target.value) } : x)) })} />
            </label>
          </div>
        ))}
        <p className="text-xs text-fg-muted">El primero empieza en la nota mínima y el segundo en la nota para aprobar.</p>
      </fieldset>

      <fieldset className={CAJA}>
        <legend className="px-1 font-bold text-cat4">Componentes de la nota (deben sumar 100 %)</legend>
        {a.componentes.map((c) => (
          <div key={c.id} className="grid grid-cols-[1fr_7rem] gap-2">
            {texto('Componente', c.nombre, (nombre) => poner({ componentes: a.componentes.map((x) => (x.id === c.id ? { ...x, nombre } : x)) }))}
            {numero('%', c.peso, (peso) => poner({ componentes: a.componentes.map((x) => (x.id === c.id ? { ...x, peso } : x)) }))}
          </div>
        ))}
      </fieldset>

      <fieldset className={CAJA}>
        <legend className="px-1 font-bold text-cat5">Periodos y plazos de registro</legend>
        {a.periodos.map((p) => {
          const cambiar = (c: Partial<Ajustes['periodos'][number]>) => poner({ periodos: a.periodos.map((x) => (x.id === p.id ? { ...x, ...c } : x)) });
          return (
            <div key={p.id} className="grid gap-2 border-b border-line pb-3 last:border-0 sm:grid-cols-[1fr_6rem_11rem_11rem_9rem]">
              <p className="self-end pb-3 font-semibold">{p.nombre}</p>
              {numero('%', p.peso, (peso) => cambiar({ peso }))}
              {texto('Registro desde', p.registro_desde ?? '', (v) => cambiar({ registro_desde: v || null }), { tipo: 'date' })}
              {texto('Registro hasta', p.registro_hasta ?? '', (v) => cambiar({ registro_hasta: v || null }), { tipo: 'date' })}
              <label className="flex min-h-[44px] items-center gap-2 self-end text-sm">
                <input type="checkbox" className="h-5 w-5" disabled={fija} checked={p.cerrado} onChange={(e) => cambiar({ cerrado: e.target.checked })} />
                Cerrado
              </label>
            </div>
          );
        })}
        <p className="text-xs text-fg-muted">Fuera de las fechas solo coordinación puede registrar. Sin fechas no hay límite. Un periodo cerrado nadie lo cambia: al cerrarlo se guardan sus definitivas y ya no se mueven aunque cambien los porcentajes. Reabrirlo las vuelve a calcular.</p>
      </fieldset>

      {!fija && (
        <div className="flex flex-wrap items-center gap-3">
          <ul className="mr-auto text-sm text-n2">
            {lista.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <button type="submit" disabled={ocupado || lista.length > 0} className="min-h-[44px] rounded-xl bg-primary px-6 text-sm font-bold text-on-primary disabled:opacity-60">
            {ocupado ? 'Guardando…' : 'Guardar configuración'}
          </button>
        </div>
      )}
      <p role="status" className="text-sm text-danger">{aviso}</p>
    </form>
  );
}
