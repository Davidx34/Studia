'use client';

// Marco del control academico: carga una vez el colegio y lo comparte, y pone la identidad y la navegacion.
import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, CalendarCheck, ClipboardList, Eye, FileText, Home, Megaphone, RotateCcw, Settings, Target } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { categoria } from '@/lib/academico/colores';
import { cargarContexto, cargarNiveles, type Institucion } from '@/lib/academico/datos';
import type { Nivel } from '@/lib/academico/reportes';

interface Colegio {
  usuario: string;
  institucion: Institucion;
  niveles: Nivel[];
}

const Contexto = createContext<Colegio | null>(null);

export function useColegio(): Colegio {
  const c = useContext(Contexto);
  if (!c) throw new Error('useColegio fuera del marco');
  return c;
}

const SECCIONES: { href: string; nombre: string; icono: typeof Home; tono: ReturnType<typeof categoria>; roles?: string[] }[] = [
  { href: '/academico', nombre: 'Inicio', icono: Home, tono: categoria(0) },
  { href: '/academico/planilla', nombre: 'Planilla', icono: ClipboardList, tono: categoria(1) },
  { href: '/academico/logros', nombre: 'Logros', icono: Target, tono: categoria(1) },
  { href: '/academico/recuperaciones', nombre: 'Recuperaciones', icono: RotateCcw, tono: categoria(2) },
  { href: '/academico/asistencia', nombre: 'Asistencia', icono: CalendarCheck, tono: categoria(4) },
  { href: '/academico/citaciones', nombre: 'Citaciones', icono: Megaphone, tono: categoria(2), roles: ['rector', 'coordinador', 'secretaria'] },
  { href: '/academico/observador', nombre: 'Observador', icono: Eye, tono: categoria(5), roles: ['rector', 'coordinador', 'docente'] },
  { href: '/academico/boletines', nombre: 'Boletines', icono: FileText, tono: categoria(0), roles: ['rector', 'coordinador', 'secretaria'] },
  { href: '/academico/reportes', nombre: 'Reportes', icono: BarChart3, tono: categoria(3) },
  { href: '/academico/configuracion', nombre: 'Configuración', icono: Settings, tono: categoria(4), roles: ['rector', 'coordinador'] },
];

export function Marco({ children }: { children: React.ReactNode }) {
  const ruta = usePathname() ?? '';
  const [colegio, setColegio] = useState<Colegio | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'sin_colegio' | 'fallo'>('cargando');

  useEffect(() => {
    cargarContexto()
      .then(async (c) => {
        const institucion = c.instituciones[0];
        if (!institucion) return setEstado('sin_colegio');
        // Sin niveles (o si fallan) la planilla funciona igual, sin etiquetas.
        const niveles = await cargarNiveles(institucion.id).catch(() => [] as Nivel[]);
        setColegio({ usuario: c.usuario, institucion, niveles });
        setEstado('listo');
      })
      .catch(() => setEstado('fallo'));
  }, []);

  const institucion = colegio?.institucion;

  return (
    <div className="theme-scope min-h-dvh bg-bg text-fg">
      <header className="border-b border-line bg-surface print:hidden">
        <div aria-hidden="true" className="flex h-1.5" style={institucion?.color ? { background: institucion.color } : undefined}>
          {!institucion?.color && [0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={`flex-1 ${categoria(i).solido}`} />)}
        </div>
        {institucion?.foto_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={institucion.foto_url} alt="" className="h-32 w-full object-cover sm:h-40" />
        )}
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          {institucion?.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={institucion.logo_url} alt={`Escudo de ${institucion.nombre}`} className="h-12 w-12 rounded-xl object-contain" />
          ) : (
            <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-xl font-bold text-on-primary">
              {institucion?.nombre.charAt(0) ?? 'S'}
            </span>
          )}
          <div className="mr-auto min-w-0">
            <p className="text-lg font-bold leading-tight">{institucion?.nombre ?? 'Control académico'}</p>
            <p className="text-xs text-fg-muted">{institucion ? `Control académico · ${institucion.anio}` : 'Stud.ia'}</p>
          </div>
          <ThemeToggle />
          <Link href="/teacher/dashboard" className="inline-flex min-h-[44px] items-center rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2">
            Ir a aprendizaje
          </Link>
        </div>
        <nav aria-label="Control académico" className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-3 sm:px-6 lg:flex-wrap">
          {SECCIONES.filter((s) => !s.roles || s.roles.some((r) => institucion?.roles.includes(r))).map(({ href, nombre, icono: Icono, tono }) => {
            const aqui = ruta === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={aqui ? 'page' : undefined}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition motion-reduce:transition-none ${
                  aqui ? `${tono.fondo} ${tono.texto} ${tono.borde}` : 'border-transparent text-fg-muted hover:bg-surface-2 hover:text-fg'
                }`}
              >
                <Icono aria-hidden="true" className={`h-4 w-4 ${tono.texto}`} />
                {nombre}
              </Link>
            );
          })}
        </nav>
        {institucion?.es_demo && <p className="bg-accent/15 px-4 py-1 text-center text-xs text-fg">Colegio de demostración: todos los nombres y las notas son inventados.</p>}
      </header>

      <main className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
        {estado === 'cargando' && <p role="status" className="text-fg-muted">Cargando…</p>}
        {estado === 'fallo' && <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">No se pudo abrir el control académico. Revisa tu conexión e intenta de nuevo.</p>}
        {estado === 'sin_colegio' && (
          <p className="rounded-xl border border-line bg-surface p-6 text-center">Tu cuenta todavía no pertenece a ningún colegio en el control académico. Pídele acceso a la coordinación.</p>
        )}
        {estado === 'listo' && colegio && <Contexto.Provider value={colegio}>{children}</Contexto.Provider>}
      </main>
    </div>
  );
}
