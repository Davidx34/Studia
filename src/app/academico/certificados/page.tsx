'use client';

// Certificados y constancias: emitir (con consecutivo), anular con motivo e imprimir. Lo impreso es la copia guardada al emitir.
import { useCallback, useEffect, useState } from 'react';
import { fechaCorta } from '@/lib/academico/asistencia';
import {
  anularCertificado, cargarCertificados, emitirCertificado, folio, mensajeSecretaria, NOMBRE_CERTIFICADO, textoCertificado, tiposPosibles,
  type Certificado, type Certificados, type TipoCertificado,
} from '@/lib/academico/secretaria';
import { useColegio } from '../Marco';

const CAMPO = 'min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 text-base text-fg';
const CAJA = 'space-y-3 rounded-2xl border border-line bg-surface p-4';
const BOTON = 'min-h-[44px] rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2';

export default function CertificadosPage() {
  const { institucion } = useColegio();
  const [d, setD] = useState<Certificados | null>(null);
  const [aviso, setAviso] = useState('');
  const [buscar, setBuscar] = useState('');
  const [estudiante, setEstudiante] = useState('');
  const [tipo, setTipo] = useState<TipoCertificado>('estudio');
  const [viendo, setViendo] = useState('');

  const cargar = useCallback(() => {
    cargarCertificados(institucion.id).then(setD).catch((e) => setAviso(mensajeSecretaria(e)));
  }, [institucion.id]);
  useEffect(cargar, [cargar]);

  if (!d) return <p role="status" className="text-fg-muted">{aviso || 'Cargando…'}</p>;
  const q = buscar.trim().toLowerCase();
  const opciones = d.estudiantes.filter((e) => !q || e.nombre.toLowerCase().includes(q)).slice(0, 40);
  const elegido = d.estudiantes.find((e) => e.id === estudiante);
  const tipos = elegido ? tiposPosibles(elegido.estado) : (['estudio'] as TipoCertificado[]);
  const abierto = d.certificados.find((c) => c.id === viendo);

  const emitir = async () => {
    try {
      const id = await emitirCertificado(estudiante, tipos.includes(tipo) ? tipo : tipos[0]);
      await cargarCertificados(institucion.id).then(setD);
      setViendo(id);
      setAviso('Documento emitido.');
    } catch (e) {
      setAviso(mensajeSecretaria(e));
    }
  };
  const anular = async (id: string) => {
    const motivo = window.prompt('¿Por qué se anula este documento?');
    if (motivo === null) return;
    try {
      await anularCertificado(id, motivo);
      await cargarCertificados(institucion.id).then(setD);
      setAviso('Documento anulado.');
    } catch (e) {
      setAviso(mensajeSecretaria(e));
    }
  };

  return (
    <>
      <div className="space-y-4 print:hidden">
        <h1 className="text-2xl font-bold">Certificados y constancias</h1>
        <p role="status" className="min-h-[1.25rem] text-sm text-fg-muted">{aviso}</p>
        {d.puede_emitir && (
          <form
            className={CAJA}
            onSubmit={(e) => {
              e.preventDefault();
              if (estudiante) void emitir();
            }}
          >
            <h2 className="font-bold text-cat1">Emitir</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm text-fg-muted">
                Buscar estudiante
                <input className={CAMPO} value={buscar} onChange={(e) => setBuscar(e.target.value)} />
              </label>
              <label className="text-sm text-fg-muted">
                Estudiante {opciones.length === 40 && '(afina la búsqueda)'}
                <select className={CAMPO} required value={estudiante} onChange={(e) => setEstudiante(e.target.value)}>
                  <option value="">Elige…</option>
                  {opciones.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nombre} · {e.grupo}
                      {e.estado === 'retirada' ? ' (retirado)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-fg-muted">
                Documento
                <select className={CAMPO} value={tipos.includes(tipo) ? tipo : tipos[0]} onChange={(e) => setTipo(e.target.value as TipoCertificado)}>
                  {tipos.map((t) => (
                    <option key={t} value={t}>
                      {NOMBRE_CERTIFICADO[t]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button type="submit" className="min-h-[44px] rounded-xl bg-primary px-5 text-sm font-bold text-on-primary">
              Emitir
            </button>
          </form>
        )}
        <section className={CAJA}>
          <h2 className="font-bold text-cat2">Emitidos</h2>
          {d.certificados.length === 0 ? (
            <p className="text-sm text-fg-muted">Todavía no se ha emitido ningún documento.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {d.certificados.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="mr-auto">
                    <strong>{folio(c)}</strong> · {NOMBRE_CERTIFICADO[c.tipo]} · {c.datos.estudiante}
                    <span className="block text-xs text-fg-muted">
                      {fechaCorta(c.emitido_en.slice(0, 10))} · {c.emitio ?? ''}
                      {c.anulado_en && <span className="text-danger"> · Anulado: {c.motivo_anulacion}</span>}
                    </span>
                  </span>
                  <button type="button" className={BOTON} aria-pressed={viendo === c.id} onClick={() => setViendo(c.id)}>
                    Ver
                  </button>
                  {d.puede_emitir && !c.anulado_en && (
                    <button type="button" className={BOTON} onClick={() => void anular(c.id)}>
                      Anular
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {abierto && <Hoja c={abierto} />}
    </>
  );
}

function Hoja({ c }: { c: Certificado }) {
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface p-6 print:border-0 print:bg-white print:p-0 print:text-black">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <p className="mr-auto text-sm text-fg-muted">Vista de impresión</p>
        <button type="button" className={BOTON} disabled={!!c.anulado_en} onClick={() => window.print()}>
          Imprimir o guardar como PDF
        </button>
      </div>
      {c.anulado_en && <p className="text-center text-2xl font-bold text-danger">ANULADO</p>}
      <div className="text-center">
        <p className="text-xl font-bold">{c.datos.institucion}</p>
        <p className="text-lg font-semibold">{NOMBRE_CERTIFICADO[c.tipo].toUpperCase()}</p>
        <p className="text-sm">Número {folio(c)}</p>
      </div>
      <p className="text-center font-semibold">HACE CONSTAR</p>
      <p>{textoCertificado(c, fechaCorta)}</p>
      {c.datos.periodos.map((p) => (
        <table key={p.nombre} className="w-full text-sm">
          <caption className="text-left font-semibold">{p.nombre}</caption>
          <tbody>
            {p.materias.map((m) => (
              <tr key={m.asignatura} className="border-t border-line">
                <th scope="row" className="text-left font-normal">{m.asignatura}</th>
                <td className="text-right tabular-nums">{m.valor}</td>
                <td className="w-32 text-right">{m.nivel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      <p className="text-sm">Se expide el {fechaCorta(c.emitido_en.slice(0, 10))} a solicitud de la parte interesada.</p>
      <div className="pt-12 text-center text-sm">
        <p className="mx-auto w-64 border-t border-current pt-1">Firma y sello</p>
      </div>
    </section>
  );
}
