'use client';

// Correo del colegio: bandejas segun el cargo, lista con filtros y lectura con respuesta.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Archive, ArchiveRestore, ArrowLeft, Inbox, Mail, MailOpen, PenSquare, Reply, RotateCcw, Send, SlidersHorizontal, Star, Trash2, Users } from 'lucide-react';
import {
  abrirHilo, cargarBuzon, cargarContextoCorreo, categoriasDe, describir, filtrarHilos, filtrosDe, GRUPO_DE, gruposDe, marcar, mensajeDe, NOMBRE_CATEGORIA, NOMBRE_GRUPO, responder, SIN_FILTROS, sinLeer, unicos,
  type Accion, type Buzon, type Carpeta, type Categoria, type Contexto, type Filtros, type Hilo, type Mensaje, type Persona, type Tipo,
} from '@/lib/correo/correo';
import { Redactar } from './Redactar';

const CAMPO = 'mt-1 w-full min-h-[40px] rounded-lg border border-line-strong bg-surface px-2 text-sm text-fg';
const COLOR: Record<Categoria, string> = { actividad: 'bg-cat1/15 text-cat1', excusa: 'bg-cat3/15 text-cat3', notas: 'bg-cat5/15 text-cat5', cita: 'bg-cat2/15 text-cat2', convivencia: 'bg-cat4/15 text-cat4', permiso: 'bg-cat6/15 text-cat6', informacion: 'bg-surface-2 text-fg-muted', otro: 'bg-surface-2 text-fg-muted' };
const VOLVER: Record<Tipo, { href: string; nombre: string }> = {
  rector: { href: '/academico', nombre: 'SOI' }, coordinador: { href: '/academico', nombre: 'SOI' }, secretaria: { href: '/academico', nombre: 'SOI' }, orientador: { href: '/academico', nombre: 'SOI' }, docente: { href: '/academico', nombre: 'SOI' },
  estudiante: { href: '/dashboard', nombre: 'Inicio' }, acudiente: { href: '/familia', nombre: 'Portal de familias' },
};

const hora = (iso: string) => {
  const d = new Date(iso);
  const hoy = d.toDateString() === new Date().toDateString();
  return d.toLocaleString('es-CO', hoy ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' });
};
const iniciales = (n: string) => n.split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

function Avatar({ persona }: { persona?: Persona }) {
  const tono = !persona ? 'bg-surface-2' : { estudiantes: 'bg-cat1/20 text-cat1', docentes: 'bg-cat2/20 text-cat2', familias: 'bg-cat3/20 text-cat3', directivos: 'bg-cat5/20 text-cat5' }[GRUPO_DE[persona.tipo]];
  return <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold ${tono}`}>{persona ? iniciales(persona.nombre) : '?'}</span>;
}

export default function CorreoPage() {
  const [contexto, setContexto] = useState<Contexto | null>(null);
  const [buzon, setBuzon] = useState<Buzon | null>(null);
  const [fallo, setFallo] = useState('');
  const [aviso, setAviso] = useState('');
  const [carpeta, setCarpeta] = useState<Carpeta>('recibidos');
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS);
  const [verFiltros, setVerFiltros] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<{ de: string; lista: Mensaje[] } | null>(null);
  const [respuesta, setRespuesta] = useState('');
  const [redactando, setRedactando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const recargar = useCallback(() => cargarBuzon().then(setBuzon).catch((e) => setFallo(mensajeDe(e))), []);

  useEffect(() => {
    cargarContextoCorreo().then(setContexto).catch((e: { code?: string }) => setFallo(e.code === 'PGRST202' ? 'El correo todavía no está instalado en la base de datos.' : e.code === '42501' ? 'Tu cuenta todavía no pertenece a un colegio, así que no tiene buzón.' : mensajeDe(e)));
    recargar();
    // Revisa si llego algo mientras la pagina esta abierta y a la vista.
    const reloj = setInterval(() => document.visibilityState === 'visible' && recargar(), 60_000);
    return () => clearInterval(reloj);
  }, [recargar]);

  const abrir = (h: Hilo) => {
    setAbierto(h.id);
    setRespuesta('');
    setMensajes(null);
    abrirHilo(h.id)
      .then((lista) => {
        setMensajes({ de: h.id, lista });
        setBuzon((b) => b && { ...b, hilos: b.hilos.map((x) => (x.id === h.id ? { ...x, leido: true } : x)) });
      })
      .catch((e) => setAviso(mensajeDe(e)));
  };

  const hacer = (ids: string[], accion: Accion) => {
    marcar(ids, accion).then(recargar).catch((e) => setAviso(mensajeDe(e)));
    if (accion === 'papelera' || accion === 'archivar' || accion === 'no_leido') setAbierto(null);
  };

  const contestar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!abierto || !respuesta.trim()) return;
    setOcupado(true);
    setAviso('');
    try {
      await responder(abierto, respuesta);
      setRespuesta('');
      setMensajes({ de: abierto, lista: await abrirHilo(abierto) });
      await recargar();
    } catch (err) {
      setAviso(mensajeDe(err));
    }
    setOcupado(false);
  };

  if (fallo) return <main className="theme-scope soi grid min-h-dvh place-items-center p-6"><div className="max-w-md space-y-3 rounded-2xl border border-line bg-surface p-6 text-center"><p role="alert">{fallo}</p><Link href="/" className="text-primary-text underline">Volver al inicio</Link></div></main>;
  if (!contexto || !buzon) return <main className="theme-scope soi grid min-h-dvh place-items-center"><p role="status" className="text-fg-muted">Abriendo tu correo…</p></main>;

  const tipo = contexto.yo.tipo;
  const gente: Record<string, Persona> = buzon.personas;
  const bandejas: { id: Carpeta; nombre: string; icono: typeof Inbox }[] = [
    { id: 'recibidos', nombre: 'Recibidos', icono: Inbox },
    { id: 'sin_leer', nombre: 'Sin leer', icono: Mail },
    ...gruposDe(tipo).map((g) => ({ id: `de_${g}` as Carpeta, nombre: `De ${NOMBRE_GRUPO[g].toLowerCase()}`, icono: Users })),
    { id: 'destacados', nombre: 'Destacados', icono: Star },
    { id: 'enviados', nombre: 'Enviados', icono: Send },
    { id: 'archivados', nombre: 'Archivados', icono: Archive },
    { id: 'papelera', nombre: 'Papelera', icono: Trash2 },
  ];
  const cuentas = sinLeer(buzon.hilos, bandejas.map((b) => b.id), gente);
  const lista = filtrarHilos(buzon.hilos, carpeta, filtros, gente);
  const hilo = buzon.hilos.find((h) => h.id === abierto) ?? null;
  const conocidos = [...contexto.contactos, ...Object.values(gente)];
  const docentes = Array.from(new Map(conocidos.filter((p) => p.tipo === 'docente').map((p) => [p.usuario, p])).values()).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const opciones = {
    curso: unicos(conocidos.filter((p) => tipo === 'docente' || tipo === 'acudiente' ? p.tipo === 'estudiante' || p.tipo === 'acudiente' : true).map((p) => p.cursos)),
    area: unicos(conocidos.map((p) => p.areas)),
    asignatura: unicos(conocidos.map((p) => p.asignaturas)),
  };
  if (tipo === 'acudiente') opciones.curso = contexto.yo.cursos;
  const activos = (Object.keys(SIN_FILTROS) as (keyof Filtros)[]).filter((k) => k !== 'texto' && k !== 'categoria' && filtros[k]).length;
  const volver = VOLVER[tipo];
  const nombreDe = (u: string) => (u === contexto.yo.usuario ? 'Yo' : gente[u]?.nombre ?? 'Cuenta retirada');
  const resumen = (h: Hilo) => (h.otros.length <= 2 ? h.otros.map(nombreDe).join(', ') : `${nombreDe(h.otros[0])} y ${h.otros.length - 1} más`) || 'Yo';

  return (
    <div className="theme-scope soi flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <Link href={volver.href} className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-sm font-medium hover:bg-surface-2">
          <ArrowLeft aria-hidden="true" size={16} />
          {volver.nombre}
        </Link>
        <h1 className="mr-auto min-w-0 truncate font-semibold">
          Correo <span className="font-normal text-fg-muted">· {contexto.colegio}</span>
        </h1>
        <input type="search" aria-label="Buscar en el correo" placeholder="Buscar por nombre, asunto o texto" value={filtros.texto} onChange={(e) => setFiltros({ ...filtros, texto: e.target.value })} className="min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3 text-sm sm:w-72" />
        <button type="button" onClick={() => setRedactando(true)} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary">
          <PenSquare aria-hidden="true" size={16} />
          Escribir
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav aria-label="Bandejas" className="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-surface p-2 md:w-52 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r">
          {bandejas.map((b) => (
            <button key={b.id} type="button" aria-current={b.id === carpeta ? 'page' : undefined} onClick={() => { setCarpeta(b.id); setAbierto(null); }} className={`flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm ${b.id === carpeta ? 'bg-primary/10 font-semibold text-primary-text' : 'hover:bg-surface-2'}`}>
              <b.icono aria-hidden="true" size={16} />
              <span className="mr-auto">{b.nombre}</span>
              {!!cuentas[b.id] && b.id !== 'enviados' && <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-on-primary" aria-label={`${cuentas[b.id]} sin leer`}>{cuentas[b.id]}</span>}
            </button>
          ))}
        </nav>

        <section aria-label="Mensajes" className={`min-h-0 flex-col border-line bg-surface md:flex md:w-[22rem] md:shrink-0 md:border-r ${hilo ? 'hidden' : 'flex flex-1 md:flex-none'}`}>
          <div className="space-y-2 border-b border-line p-2">
            <div className="flex gap-2">
              <select aria-label="Tipo de asunto" value={filtros.categoria} onChange={(e) => setFiltros({ ...filtros, categoria: e.target.value as Categoria | '' })} className="min-h-[40px] flex-1 rounded-lg border border-line-strong bg-surface px-2 text-sm">
                <option value="">Todos los asuntos</option>
                {categoriasDe(tipo).map((c) => (
                  <option key={c} value={c}>{NOMBRE_CATEGORIA[c]}</option>
                ))}
              </select>
              <button type="button" aria-expanded={verFiltros} onClick={() => setVerFiltros((v) => !v)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line-strong px-3 text-sm">
                <SlidersHorizontal aria-hidden="true" size={14} />
                Filtros{activos ? ` (${activos})` : ''}
              </button>
            </div>
            {verFiltros && (
              <div className="grid grid-cols-2 gap-2">
                {filtrosDe(tipo).map((f) => (
                  <label key={f} className="text-xs text-fg-muted">
                    {{ curso: 'Curso', area: 'Área', docente: 'Docente', asignatura: 'Asignatura' }[f]}
                    <select value={filtros[f]} onChange={(e) => setFiltros({ ...filtros, [f]: e.target.value })} className={CAMPO}>
                      <option value="">Todos</option>
                      {f === 'docente' ? docentes.map((d) => <option key={d.usuario} value={d.usuario}>{d.nombre}</option>) : opciones[f].map((o) => <option key={o}>{o}</option>)}
                    </select>
                  </label>
                ))}
                {(['desde', 'hasta'] as const).map((k) => (
                  <label key={k} className="text-xs capitalize text-fg-muted">
                    {k}
                    <input type="date" value={filtros[k]} onChange={(e) => setFiltros({ ...filtros, [k]: e.target.value })} className={CAMPO} />
                  </label>
                ))}
                <button type="button" onClick={() => setFiltros(SIN_FILTROS)} className="col-span-2 text-left text-sm text-primary-text underline">Quitar filtros</button>
              </div>
            )}
            <p className="flex items-center justify-between text-xs text-fg-muted">
              <span>{lista.length} {lista.length === 1 ? 'conversación' : 'conversaciones'}</span>
              {lista.some((h) => !h.leido) && <button type="button" onClick={() => hacer(lista.filter((h) => !h.leido).map((h) => h.id), 'leido')} className="text-primary-text underline">Marcar todas como leídas</button>}
            </p>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {lista.map((h) => (
              <li key={h.id} className={`border-b border-line ${h.id === abierto ? 'bg-primary/10' : !h.leido ? 'bg-primary/5' : ''}`}>
                <button type="button" onClick={() => abrir(h)} className="flex w-full gap-2 p-3 text-left hover:bg-surface-2">
                  <Avatar persona={gente[h.otros[0]]} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={`truncate text-sm ${h.leido ? '' : 'font-bold'}`}>{resumen(h)}</span>
                      <span className="shrink-0 text-xs text-fg-muted">{hora(h.ultimo_en)}</span>
                    </span>
                    <span className={`block truncate text-sm ${h.leido ? 'text-fg-muted' : 'font-semibold'}`}>
                      {!h.leido && <span className="sr-only">Sin leer. </span>}
                      {h.destacado && <Star aria-label="Destacado" size={12} className="mr-1 inline fill-current text-accent-text" />}
                      {h.asunto}
                      {h.mensajes > 1 ? ` (${h.mensajes})` : ''}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`shrink-0 rounded-full px-2 text-[11px] font-medium ${COLOR[h.categoria]}`}>{NOMBRE_CATEGORIA[h.categoria]}</span>
                      <span className="truncate text-xs text-fg-muted">{h.extracto}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
            {lista.length === 0 && (
              <li className="p-6 text-center text-sm text-fg-muted">
                <MailOpen aria-hidden="true" className="mx-auto mb-2" size={28} />
                {buzon.hilos.length === 0 ? 'Todavía no tienes mensajes. Usa «Escribir» para empezar.' : 'No hay mensajes en esta bandeja con esos filtros.'}
              </li>
            )}
          </ul>
        </section>

        <main aria-label="Lectura" className={`min-h-0 flex-1 flex-col overflow-y-auto ${hilo ? 'flex' : 'hidden md:flex'}`}>
          {aviso && <p role="status" className="m-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm">{aviso}</p>}
          {!hilo ? (
            <div className="grid flex-1 place-items-center p-6 text-center text-fg-muted">
              <div>
                <Mail aria-hidden="true" className="mx-auto mb-2" size={36} />
                <p>Elige un mensaje para leerlo.</p>
              </div>
            </div>
          ) : (
            <article className="mx-auto w-full max-w-3xl space-y-3 p-3">
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" onClick={() => setAbierto(null)} className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2 text-sm md:hidden"><ArrowLeft aria-hidden="true" size={16} />Volver</button>
                <span className="mr-auto" />
                {([
                  hilo.destacado ? ['quitar_destacado', 'Quitar destacado', Star] : ['destacar', 'Destacar', Star],
                  ['no_leido', 'Marcar sin leer', Mail],
                  hilo.archivado ? ['desarchivar', 'Sacar del archivo', ArchiveRestore] : ['archivar', 'Archivar', Archive],
                  hilo.papelera ? ['restaurar', 'Restaurar', RotateCcw] : ['papelera', 'Mover a la papelera', Trash2],
                ] as [Accion, string, typeof Star][]).map(([accion, nombre, Icono]) => (
                  <button key={accion} type="button" onClick={() => hacer([hilo.id], accion)} aria-label={nombre} title={nombre} className="grid h-11 w-11 place-items-center rounded-lg border border-line bg-surface hover:bg-surface-2">
                    <Icono aria-hidden="true" size={16} className={accion === 'quitar_destacado' ? 'fill-current text-accent-text' : ''} />
                  </button>
                ))}
              </div>
              <header>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COLOR[hilo.categoria]}`}>{NOMBRE_CATEGORIA[hilo.categoria]}</span>
                <h2 className="mt-1 break-words text-xl font-semibold">{hilo.asunto}</h2>
                <p className="text-sm text-fg-muted">Con {hilo.otros.length > 6 ? `${hilo.otros.length} personas` : hilo.otros.map((u) => (gente[u] ? `${gente[u].nombre} (${describir(gente[u])})` : 'Cuenta retirada')).join('; ')}</p>
              </header>
              {mensajes?.de !== hilo.id ? (
                <p role="status" className="text-fg-muted">Abriendo…</p>
              ) : (
                <>
                  {mensajes.lista.map((m, i) => (
                    <div key={i} className={`rounded-2xl border p-4 ${m.autor === contexto.yo.usuario ? 'border-primary/30 bg-primary/5' : 'border-line bg-surface'}`}>
                      <div className="mb-2 flex items-center gap-2">
                        <Avatar persona={gente[m.autor] ?? (m.autor === contexto.yo.usuario ? { ...contexto.yo, asignaturas: [], areas: [], de: [] } : undefined)} />
                        <p className="min-w-0 flex-1 text-sm">
                          <span className="font-semibold">{nombreDe(m.autor)}</span>
                          <span className="block truncate text-xs text-fg-muted">{m.autor === contexto.yo.usuario ? contexto.yo.nombre : gente[m.autor] ? describir(gente[m.autor]) : ''}</span>
                        </p>
                        <time dateTime={m.en} className="text-xs text-fg-muted">{new Date(m.en).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}</time>
                      </div>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.cuerpo}</p>
                    </div>
                  ))}
                  <form onSubmit={contestar} className="space-y-2 rounded-2xl border border-line bg-surface p-3">
                    <label className="flex items-center gap-1.5 text-sm font-medium">
                      <Reply aria-hidden="true" size={14} />
                      Responder{hilo.otros.length > 1 ? ' a todos' : ''}
                    </label>
                    <textarea aria-label="Tu respuesta" required maxLength={5000} rows={4} value={respuesta} onChange={(e) => setRespuesta(e.target.value)} className="w-full rounded-lg border border-line-strong bg-surface p-2 text-sm" />
                    <button type="submit" disabled={ocupado || !respuesta.trim()} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50">
                      <Send aria-hidden="true" size={14} />
                      {ocupado ? 'Enviando…' : 'Enviar respuesta'}
                    </button>
                  </form>
                </>
              )}
            </article>
          )}
        </main>
      </div>
      {redactando && (
        <Redactar
          contexto={contexto}
          cerrar={() => setRedactando(false)}
          enviado={(n) => {
            setRedactando(false);
            setAviso(n === 1 ? 'Mensaje enviado.' : `Mensaje enviado a ${n} personas por separado.`);
            setCarpeta('enviados');
            setAbierto(null);
            recargar();
          }}
        />
      )}
    </div>
  );
}
