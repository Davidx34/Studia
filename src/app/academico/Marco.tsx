'use client';

// Marco del control academico: carga una vez el colegio y lo comparte, y pone la identidad y la navegacion.
import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Accessibility, Award, Gauge, BarChart3, Contact, Inbox, Radar, Route, DoorOpen, Send, Layers, CalendarCheck, CalendarDays, ClipboardList, Eye, FileText, GraduationCap, HeartHandshake, Home, Megaphone, RotateCcw, MessageSquare, School, Settings, UserCog, Table2, Target, UserRound, Users } from 'lucide-react';
import { CambiarRol } from '@/components/ui/CambiarRol';
import { LogoutButton } from '@/components/LogoutButton';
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

interface Seccion {
  href: string;
  nombre: string;
  icono: typeof Home;
  tono: ReturnType<typeof categoria>;
  roles?: string[];
}

const ADMINISTRATIVOS = ['rector', 'coordinador', 'secretaria'];

// El menu va en dos niveles: el grupo y, debajo, sus pantallas.
const GRUPOS: { nombre: string; icono: typeof Home; tono: ReturnType<typeof categoria>; secciones: Seccion[] }[] = [
  { nombre: 'Inicio', icono: Home, tono: categoria(0), secciones: [{ href: '/academico', nombre: 'Inicio', icono: Home, tono: categoria(0) }] },
  {
    nombre: 'Notas',
    icono: ClipboardList,
    tono: categoria(1),
    secciones: [
      { href: '/academico/planilla', nombre: 'Planilla', icono: ClipboardList, tono: categoria(1) },
      { href: '/academico/logros', nombre: 'Logros', icono: Target, tono: categoria(1) },
      { href: '/academico/recuperaciones', nombre: 'Recuperaciones', icono: RotateCcw, tono: categoria(1) },
      { href: '/academico/aprendizaje', nombre: 'Aprendizaje', icono: GraduationCap, tono: categoria(1), roles: [...ADMINISTRATIVOS, 'docente'] },
      { href: '/academico/boletines', nombre: 'Boletines', icono: FileText, tono: categoria(1), roles: ADMINISTRATIVOS },
    ],
  },
  {
    nombre: 'Convivencia',
    icono: Eye,
    tono: categoria(2),
    secciones: [
      { href: '/academico/asistencia', nombre: 'Asistencia', icono: CalendarCheck, tono: categoria(2) },
      { href: '/academico/citaciones', nombre: 'Citaciones', icono: Megaphone, tono: categoria(2), roles: ADMINISTRATIVOS },
      { href: '/academico/observador', nombre: 'Observador', icono: Eye, tono: categoria(2), roles: ['rector', 'coordinador', 'docente'] },
      { href: '/academico/inclusion', nombre: 'Inclusión', icono: Accessibility, tono: categoria(2), roles: ['rector', 'coordinador', 'docente', 'orientador'] },
      { href: '/academico/orientacion', nombre: 'Orientación', icono: HeartHandshake, tono: categoria(2), roles: ['rector', 'coordinador', 'docente', 'orientador'] },
    ],
  },
  {
    nombre: 'Reportes',
    icono: BarChart3,
    tono: categoria(3),
    secciones: [
      { href: '/academico/reportes', nombre: 'Comparativos', icono: BarChart3, tono: categoria(3) },
      { href: '/academico/tablero', nombre: 'Estado del colegio', icono: Gauge, tono: categoria(0), roles: ['rector', 'coordinador'] },
      { href: '/academico/coordinacion', nombre: 'Seguimiento', icono: Radar, tono: categoria(1), roles: ['rector', 'coordinador'] },
      { href: '/academico/trazabilidad', nombre: 'Trazabilidad', icono: Route, tono: categoria(2), roles: ['rector', 'coordinador', 'docente'] },
      { href: '/academico/panorama', nombre: 'Aprendizaje por grado', icono: GraduationCap, tono: categoria(3), roles: ADMINISTRATIVOS },
      { href: '/academico/consolidado', nombre: 'Consolidado', icono: Table2, tono: categoria(3), roles: ADMINISTRATIVOS },
    ],
  },
  {
    nombre: 'Comunicación',
    icono: MessageSquare,
    tono: categoria(3),
    secciones: [
      { href: '/academico/comunicados', nombre: 'Comunicados del curso', icono: Send, tono: categoria(3), roles: ['rector', 'coordinador', 'docente'] },
      { href: '/academico/permisos', nombre: 'Permisos', icono: DoorOpen, tono: categoria(3), roles: [...ADMINISTRATIVOS, 'docente'] },
      { href: '/academico/avisos', nombre: 'Avisos y agenda', icono: Megaphone, tono: categoria(3), roles: [...ADMINISTRATIVOS, 'docente', 'orientador'] },
      { href: '/academico/pqr', nombre: 'PQR', icono: MessageSquare, tono: categoria(3), roles: [...ADMINISTRATIVOS, 'docente', 'orientador'] },
    ],
  },
  {
    nombre: 'Colegio',
    icono: School,
    tono: categoria(5),
    secciones: [
      { href: '/academico/estudiantes', nombre: 'Estudiantes', icono: UserRound, tono: categoria(5), roles: [...ADMINISTRATIVOS, 'docente'] },
      { href: '/academico/carga', nombre: 'Carga académica', icono: Users, tono: categoria(5), roles: [...ADMINISTRATIVOS, 'docente'] },
      { href: '/academico/horarios', nombre: 'Horarios', icono: CalendarDays, tono: categoria(5), roles: [...ADMINISTRATIVOS, 'docente'] },
      { href: '/academico/secretaria', nombre: 'Pendientes', icono: Inbox, tono: categoria(5), roles: ADMINISTRATIVOS },
      { href: '/academico/certificados', nombre: 'Certificados', icono: Award, tono: categoria(5), roles: ADMINISTRATIVOS },
      { href: '/academico/directorio', nombre: 'Directorio', icono: Contact, tono: categoria(5), roles: [...ADMINISTRATIVOS, 'docente', 'orientador'] },
      { href: '/academico/administracion', nombre: 'Administración', icono: UserCog, tono: categoria(5), roles: ['coordinador', 'secretaria'] },
    ],
  },
  { nombre: 'Configuración', icono: Settings, tono: categoria(4), secciones: [
      { href: '/academico/configuracion', nombre: 'Configuración', icono: Settings, tono: categoria(4), roles: ['rector', 'coordinador'] },
      { href: '/academico/areas', nombre: 'Áreas', icono: Layers, tono: categoria(4), roles: ['rector', 'coordinador'] },
    ],
  },
];

const enlace = (activo: boolean, tono: ReturnType<typeof categoria>) =>
  `inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition motion-reduce:transition-none ${
    activo ? `${tono.fondo} ${tono.texto} ${tono.borde}` : 'border-transparent text-fg-muted hover:bg-surface-2 hover:text-fg'
  }`;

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
  const grupos = GRUPOS.map((g) => ({ ...g, secciones: g.secciones.filter((x) => !x.roles || x.roles.some((r) => institucion?.roles.includes(r))) })).filter((g) => g.secciones.length > 0);
  const grupoActual = grupos.find((g) => g.secciones.some((x) => x.href === ruta));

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
          <CambiarRol />
          <LogoutButton />
          <Link href="/teacher/dashboard" className="inline-flex min-h-[44px] items-center rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2">
            Ir a aprendizaje
          </Link>
        </div>
        <nav aria-label="Control académico" className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-2 sm:px-6">
          {grupos.map(({ nombre, icono: Icono, tono, secciones }) => (
            <Link key={nombre} href={secciones[0].href} aria-current={nombre === grupoActual?.nombre ? 'true' : undefined} className={enlace(nombre === grupoActual?.nombre, tono)}>
              <Icono aria-hidden="true" className={`h-4 w-4 ${tono.texto}`} />
              {nombre}
            </Link>
          ))}
        </nav>
        {grupoActual && grupoActual.secciones.length > 1 && (
          <nav aria-label={grupoActual.nombre} className="mx-auto flex max-w-7xl gap-1 overflow-x-auto border-t border-line px-4 py-2 sm:px-6">
            {grupoActual.secciones.map(({ href, nombre, icono: Icono, tono }) => (
              <Link key={href} href={href} aria-current={ruta === href ? 'page' : undefined} className={enlace(ruta === href, tono)}>
                <Icono aria-hidden="true" className="h-4 w-4" />
                {nombre}
              </Link>
            ))}
          </nav>
        )}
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
