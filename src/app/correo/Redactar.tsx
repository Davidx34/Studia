'use client';

// Ventana para escribir: destinatarios con filtros por cargo y curso, tipo de asunto con plantilla y borrador guardado en el equipo.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { categoriasDe, describir, enviar, GRUPO_DE, gruposDe, mensajeDe, NOMBRE_CATEGORIA, NOMBRE_GRUPO, plantilla, unicos, type Categoria, type Contexto, type Grupo } from '@/lib/correo/correo';

const CAMPO = 'mt-1 w-full min-h-[44px] rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg';

interface Borrador {
  para: string[];
  categoria: Categoria;
  asunto: string;
  cuerpo: string;
}

export function Redactar({ contexto, cerrar, enviado }: { contexto: Contexto; cerrar: () => void; enviado: (hilos: number) => void }) {
  const { yo, contactos } = contexto;
  const llave = `soi-correo-borrador:${yo.usuario}`;
  const categorias = categoriasDe(yo.tipo);
  const [b, setB] = useState<Borrador>(() => {
    const vacio: Borrador = { para: [], categoria: 'informacion', asunto: '', cuerpo: '' };
    try {
      const g = JSON.parse(localStorage.getItem(llave) ?? 'null') as Borrador | null;
      return g && Array.isArray(g.para) && categorias.includes(g.categoria) ? { ...vacio, ...g, para: g.para.filter((u) => contactos.some((c) => c.usuario === u)) } : vacio;
    } catch {
      return vacio;
    }
  });
  const grupos = gruposDe(yo.tipo).filter((g) => contactos.some((c) => GRUPO_DE[c.tipo] === g));
  const [grupo, setGrupo] = useState<Grupo>(grupos[0] ?? 'directivos');
  const [curso, setCurso] = useState('');
  const [buscar, setBuscar] = useState('');
  const [fallo, setFallo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialogo.current?.showModal();
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(llave, JSON.stringify(b));
    } catch {
      // sin almacenamiento no hay borrador
    }
  }, [b, llave]);

  const delGrupo = contactos.filter((c) => GRUPO_DE[c.tipo] === grupo);
  const cursos = grupo === 'estudiantes' || grupo === 'familias' ? unicos(delGrupo.map((c) => c.cursos)) : [];
  const texto = buscar.trim().toLowerCase();
  const visibles = useMemo(
    () => delGrupo.filter((c) => (!curso || c.cursos.includes(curso)) && (!texto || `${c.nombre} ${describir(c)}`.toLowerCase().includes(texto))),
    [delGrupo, curso, texto],
  );
  const elegidos = contactos.filter((c) => b.para.includes(c.usuario));
  const poner = (usuarios: string[], si: boolean) => setB((x) => ({ ...x, para: si ? Array.from(new Set([...x.para, ...usuarios])) : x.para.filter((u) => !usuarios.includes(u)) }));
  const todos = visibles.length > 0 && visibles.every((c) => b.para.includes(c.usuario));
  const puedeMasivo = yo.tipo !== 'estudiante' && yo.tipo !== 'acudiente';
  const aparte = elegidos.length > 1 && elegidos.some((c) => c.tipo === 'estudiante' || c.tipo === 'acudiente');

  const cambiarCategoria = (categoria: Categoria) => {
    const nueva = plantilla(categoria, yo.tipo);
    const antes = plantilla(b.categoria, yo.tipo);
    // No se pisa lo que la persona ya escribio.
    setB((x) => ({ ...x, categoria, asunto: x.asunto === '' || x.asunto === antes.asunto ? nueva.asunto : x.asunto, cuerpo: x.cuerpo === '' || x.cuerpo === antes.cuerpo ? nueva.cuerpo : x.cuerpo }));
  };

  const mandar = async (e: React.FormEvent) => {
    e.preventDefault();
    setFallo('');
    setOcupado(true);
    try {
      const n = await enviar(b.para, b.asunto, b.categoria, b.cuerpo);
      try {
        localStorage.removeItem(llave);
      } catch {
        // nada que borrar
      }
      enviado(n);
    } catch (err) {
      setFallo(mensajeDe(err));
      setOcupado(false);
    }
  };

  return (
    <dialog ref={dialogo} onClose={cerrar} aria-label="Escribir mensaje" className="m-auto h-[92dvh] w-[min(60rem,96vw)] rounded-2xl border border-line bg-surface p-0 text-fg backdrop:bg-black/50">
      <form onSubmit={mandar} className="flex h-full flex-col">
        <header className="flex items-center justify-between border-b border-line px-4 py-2">
          <h2 className="font-semibold">Escribir mensaje</h2>
          <button type="button" onClick={() => dialogo.current?.close()} aria-label="Cerrar (el borrador se guarda)" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-surface-2">
            <X aria-hidden="true" size={18} />
          </button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 md:grid md:grid-cols-[18rem_1fr]">
          <section aria-label="Destinatarios" className="flex shrink-0 flex-col gap-2 md:min-h-0">
            <div role="group" aria-label="Tipo de destinatario" className="flex flex-wrap gap-1">
              {grupos.map((g) => (
                <button key={g} type="button" aria-pressed={g === grupo} onClick={() => { setGrupo(g); setCurso(''); }} className={`min-h-[36px] rounded-full border px-3 text-sm ${g === grupo ? 'border-primary bg-primary text-on-primary' : 'border-line'}`}>
                  {NOMBRE_GRUPO[g]}
                </button>
              ))}
            </div>
            <input type="search" aria-label="Buscar persona" placeholder="Buscar por nombre o materia" value={buscar} onChange={(e) => setBuscar(e.target.value)} className={CAMPO} />
            {cursos.length > 1 && (
              <select aria-label="Curso" value={curso} onChange={(e) => setCurso(e.target.value)} className={CAMPO}>
                <option value="">Todos los cursos</option>
                {cursos.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
            {puedeMasivo && visibles.length > 1 && (
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={todos} onChange={(e) => poner(visibles.map((c) => c.usuario), e.target.checked)} />
                Elegir los {visibles.length}
              </label>
            )}
            <ul className="max-h-64 min-h-[8rem] flex-1 overflow-y-auto rounded-lg border border-line md:max-h-none">
              {visibles.slice(0, 150).map((c) => (
                <li key={c.usuario}>
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2 px-2 py-1 hover:bg-surface-2">
                    <input type="checkbox" checked={b.para.includes(c.usuario)} onChange={(e) => poner([c.usuario], e.target.checked)} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{c.nombre}</span>
                      <span className="block truncate text-xs text-fg-muted">{describir(c)}</span>
                    </span>
                  </label>
                </li>
              ))}
              {visibles.length === 0 && <li className="p-3 text-sm text-fg-muted">Nadie con ese filtro.</li>}
              {visibles.length > 150 && <li className="p-2 text-xs text-fg-muted">Se muestran 150; usa la búsqueda o el curso.</li>}
            </ul>
          </section>
          <section aria-label="Mensaje" className="flex shrink-0 flex-col gap-2 md:min-h-0">
            <p className="text-sm">
              <span className="text-fg-muted">Para: </span>
              {elegidos.length === 0 ? <span className="text-fg-muted">elige a quién en la lista</span> : elegidos.length <= 4 ? elegidos.map((c) => c.nombre).join('; ') : `${elegidos.slice(0, 3).map((c) => c.nombre).join('; ')} y ${elegidos.length - 3} más`}
              {elegidos.length > 0 && (
                <button type="button" onClick={() => setB((x) => ({ ...x, para: [] }))} className="ml-2 text-xs text-primary-text underline">
                  Quitar todos
                </button>
              )}
            </p>
            {aparte && <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs">Cada persona recibirá su propio mensaje; no se verán entre sí.</p>}
            <div role="group" aria-label="Tipo de asunto" className="flex flex-wrap gap-1">
              {categorias.map((c) => (
                <button key={c} type="button" aria-pressed={c === b.categoria} onClick={() => cambiarCategoria(c)} className={`min-h-[36px] rounded-full border px-3 text-sm ${c === b.categoria ? 'border-primary bg-primary/10 font-semibold text-primary-text' : 'border-line text-fg-muted'}`}>
                  {NOMBRE_CATEGORIA[c]}
                </button>
              ))}
            </div>
            <label className="text-xs text-fg-muted">
              Asunto
              <input required maxLength={140} value={b.asunto} onChange={(e) => setB((x) => ({ ...x, asunto: e.target.value }))} className={CAMPO} />
            </label>
            <label className="flex min-h-0 flex-1 flex-col text-xs text-fg-muted">
              Mensaje
              <textarea required maxLength={5000} value={b.cuerpo} onChange={(e) => setB((x) => ({ ...x, cuerpo: e.target.value }))} className={`${CAMPO} min-h-[12rem] flex-1 py-2 leading-relaxed`} />
            </label>
          </section>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
          <p role="alert" className="text-sm text-danger">{fallo}</p>
          <button type="submit" disabled={ocupado || b.para.length === 0 || !b.asunto.trim() || !b.cuerpo.trim()} className="ml-auto inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-on-primary disabled:opacity-50">
            <Send aria-hidden="true" size={16} />
            {ocupado ? 'Enviando…' : 'Enviar'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
