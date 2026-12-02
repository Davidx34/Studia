'use client';

// Tablero del rector: primero lo que pide atencion y despues el detalle. Solo cifras agregadas.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { asistenciaDe, cargarTablero, porcentajeDe, prioridades, type Tablero } from '@/lib/academico/tablero';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';

export default function TableroPage() {
  const { institucion } = useColegio();
  const [periodo, setPeriodo] = useState(() => (institucion.periodos.find((p) => !p.cerrado) ?? institucion.periodos[0])?.id ?? '');
  const [d, setD] = useState<Tablero | null>(null);
  const [fallo, setFallo] = useState('');

  useEffect(() => {
    if (!periodo) return;
    setD(null);
    cargarTablero(institucion.id, periodo)
      .then(setD)
      .catch((e: { code?: string }) => setFallo(e.code === '42501' ? 'El tablero lo ven rectoría y la coordinación general.' : 'No se pudo cargar. Revisa tu conexión.'));
  }, [institucion.id, periodo]);

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-2xl font-bold">Estado del colegio</h1>
        <label className="text-sm text-fg-muted">
          Periodo
          <select className={CAMPO} value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            {institucion.periodos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
                {p.cerrado ? ' (cerrado)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!d ? <p role="status" className="text-fg-muted">{fallo || 'Calculando…'}</p> : <Contenido d={d} abiertos={institucion.periodos.filter((p) => !p.cerrado).map((p) => p.numero)} />}
    </>
  );
}

function Contenido({ d, abiertos }: { d: Tablero; abiertos: number[] }) {
  const lista = prioridades(d);
  const ultimo = d.tendencia[d.tendencia.length - 1];
  const asistencia = asistenciaDe(d.asistencia.actual);
  const tarjetas: [string, string | number, string, string][] = [
    ['Estudiantes activos', d.matricula.activos, `${d.matricula.retirados} retirados`, 'text-cat1'],
    ['Promedio del colegio', ultimo?.promedio ?? '—', ultimo ? `${porcentajeDe(ultimo.con_reprobadas, ultimo.estudiantes)} % con alguna materia perdida` : 'sin notas', 'text-cat2'],
    ['En riesgo de perder el año', ultimo?.en_riesgo ?? '—', ultimo ? `de ${ultimo.estudiantes}` : '', 'text-cat5'],
    ['Asistencia (30 días)', asistencia === null ? '—' : `${asistencia} %`, `${d.asistencia.actual?.sin_justificar ?? 0} novedades sin justificar`, 'text-cat3'],
  ];
  const convivencia = Object.entries(d.convivencia);
  return (
    <>
      <section className={CAJA}>
        <h2 className="font-bold text-cat5">Prioridades</h2>
        {lista.length === 0 ? (
          <p className="text-sm text-fg-muted">Con las cifras actuales no hay nada que supere los umbrales.</p>
        ) : (
          <ol className="space-y-2">
            {lista.map((p) => (
              <li key={p.titulo}>
                <Link href={p.href} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3 hover:bg-surface-2">
                  <span className={`rounded-lg px-2 py-1 text-xs font-bold ${p.nivel === 'alta' ? 'bg-danger/15 text-danger' : 'bg-cat3/15 text-cat3'}`}>{p.nivel === 'alta' ? 'Alta' : 'Media'}</span>
                  <span className="mr-auto">
                    <span className="block font-semibold">{p.titulo}</span>
                    <span className="block text-sm text-fg-muted">{p.detalle}</span>
                  </span>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tarjetas.map(([titulo, valor, nota, color]) => (
          <div key={titulo} className="rounded-2xl border border-line bg-surface p-4">
            <p className="text-xs text-fg-muted">{titulo}</p>
            <p className={`text-3xl font-bold tabular-nums ${color}`}>{valor}</p>
            <p className="text-xs text-fg-muted">{nota}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={CAJA}>
          <h2 className="font-bold text-cat1">Evolución por periodo</h2>
          <ul className="space-y-2 text-sm">
            {d.tendencia.map((t) => (
              <li key={t.numero} className="flex items-center gap-3">
                <span className="w-24 shrink-0">Periodo {t.numero}{abiertos.includes(t.numero) && '*'}</span>
                <span className="h-3 flex-1 rounded-full bg-surface-2">
                  <span className="block h-3 rounded-full bg-cat1" style={{ width: `${t.promedio}%` }} />
                </span>
                <span className="w-8 text-right font-bold tabular-nums">{t.promedio}</span>
                <span className="w-24 text-right text-fg-muted">{t.en_riesgo} en riesgo</span>
              </li>
            ))}
          </ul>
          {d.tendencia.some((t) => abiertos.includes(t.numero)) && <p className="text-xs text-fg-muted">* Periodo abierto: cifras parciales. Compararlo con uno cerrado puede engañar.</p>}
        </section>

        <section className={CAJA}>
          <h2 className="font-bold text-cat2">Reprobación por área</h2>
          <ul className="space-y-2 text-sm">
            {d.areas.map((a) => (
              <li key={a.area} className="flex items-center gap-3">
                <span className="w-36 shrink-0 truncate" title={a.area}>{a.area}</span>
                <span className="h-3 flex-1 rounded-full bg-surface-2">
                  <span className="block h-3 rounded-full bg-cat5" style={{ width: `${a.reprobacion}%` }} />
                </span>
                <span className="w-12 text-right font-bold tabular-nums">{a.reprobacion} %</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className={`${CAJA} overflow-x-auto`}>
        <h2 className="font-bold text-cat4">Por grado</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-fg-muted">
              <th scope="col">Grado</th>
              <th scope="col" className="text-center">Estudiantes</th>
              <th scope="col" className="text-center">Promedio</th>
              <th scope="col" className="text-center">En riesgo</th>
            </tr>
          </thead>
          <tbody>
            {d.grados.map((g) => (
              <tr key={g.grado} className="border-t border-line">
                <th scope="row" className="py-1 text-left font-normal">{g.grado}.º</th>
                <td className="text-center tabular-nums">{g.estudiantes}</td>
                <td className="text-center tabular-nums">{g.promedio}</td>
                <td className="text-center tabular-nums">
                  {g.en_riesgo} ({porcentajeDe(g.en_riesgo, g.estudiantes)} %)
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={CAJA}>
        <h2 className="font-bold text-cat6">Convivencia, registro y aprendizaje</h2>
        <p className="text-sm">
          Observaciones (60 días): {convivencia.length === 0 ? 'ninguna registrada' : convivencia.map(([n, c]) => `${n}: ${c}`).join(' · ')}
        </p>
        <p className="text-sm">
          Registro docente: {d.registro.sin_notas} cursos sin notas, {d.registro.sin_asistencia} sin asistencia en 14 días, {d.registro.sin_docente} sin docente (de {d.registro.cursos}).
        </p>
        <p className="text-sm">
          App de aprendizaje: {d.aprendizaje.cursos_conectados} de {d.registro.cursos} cursos conectados · {d.aprendizaje.con_cuenta} de {d.matricula.activos} estudiantes con cuenta.
        </p>
        <p className="text-sm">
          Atención: {d.pendientes.pqr_abiertas} PQR abiertas · {d.pendientes.permisos} permisos por resolver · {d.pendientes.citaciones_sin_respuesta} citaciones sin respuesta.
        </p>
      </section>
    </>
  );
}
