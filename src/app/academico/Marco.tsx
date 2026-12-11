'use client';

// Marco del SOI: carga una vez el colegio y lo comparte, y pone la identidad y la navegacion.
import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Accessibility, Award, Gauge, BarChart3, Contact, Inbox, Radar, Route, DoorOpen, Send, Layers, CalendarCheck, CalendarDays, ClipboardList, Eye, FileText, GraduationCap, HeartHandshake, Home, Megaphone, RotateCcw, MessageSquare, Settings, UserCog, Table2, Target, UserRound, Users } from 'lucide-react';
import { CambiarRol } from '@/components/ui/CambiarRol';
import { AccesoCorreo } from '@/components/correo/AccesoCorreo';
import { LogoutButton } from '@/components/LogoutButton';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Estructura, type GrupoMenu } from '@/components/soi/Estructura';
import { cargarContexto, cargarNiveles, type Institucion } from '@/lib/academico/datos';
import type { Nivel } from '@/lib/academico/reportes';
import { Asistente } from './Asistente';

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
  roles?: string[];
}

const ADMINISTRATIVOS = ['rector', 'coordinador', 'secretaria'];

// El menu lateral muestra cada grupo con sus pantallas.
const GRUPOS: { nombre: string; secciones: Seccion[] }[] = [
  { nombre: 'Inicio', secciones: [{ href: '/academico', nombre: 'Inicio', icono: Home }] },
  {
    nombre: 'Notas',
    secciones: [
      { href: '/academico/planilla', nombre: 'Planilla', icono: ClipboardList },
      { href: '/academico/logros', nombre: 'Logros', icono: Target },
      { href: '/academico/recuperaciones', nombre: 'Recuperaciones', icono: RotateCcw },
      { href: '/academico/aprendizaje', nombre: 'Aprendizaje', icono: GraduationCap, roles: [...ADMINISTRATIVOS, 'docente'] },
      { href: '/academico/boletines', nombre: 'Boletines', icono: FileText, roles: ADMINISTRATIVOS },
    ],
  },
  {
    nombre: 'Convivencia',
    secciones: [
      { href: '/academico/asistencia', nombre: 'Asistencia', icono: CalendarCheck },
      { href: '/academico/citaciones', nombre: 'Citaciones', icono: Megaphone, roles: ADMINISTRATIVOS },
      { href: '/academico/observador', nombre: 'Observador', icono: Eye, roles: ['rector', 'coordinador', 'docente'] },
      { href: '/academico/inclusion', nombre: 'Inclusión', icono: Accessibility, roles: ['rector', 'coordinador', 'docente', 'orientador'] },
      { href: '/academico/orientacion', nombre: 'Orientación', icono: HeartHandshake, roles: ['rector', 'coordinador', 'docente', 'orientador'] },
    ],
  },
  {
    nombre: 'Reportes',
    secciones: [
      { href: '/academico/reportes', nombre: 'Reportes gráficos', icono: BarChart3 },
      { href: '/academico/tablero', nombre: 'Estado del colegio', icono: Gauge, roles: ['rector', 'coordinador'] },
      { href: '/academico/coordinacion', nombre: 'Seguimiento', icono: Radar, roles: ['rector', 'coordinador'] },
      { href: '/academico/trazabilidad', nombre: 'Trazabilidad', icono: Route, roles: ['rector', 'coordinador', 'docente'] },
      { href: '/academico/panorama', nombre: 'Aprendizaje del colegio', icono: GraduationCap, roles: ADMINISTRATIVOS },
      { href: '/academico/consolidado', nombre: 'Consolidado', icono: Table2, roles: ADMINISTRATIVOS },
    ],
  },
  {
    nombre: 'Comunicación',
    secciones: [
      { href: '/academico/comunicados', nombre: 'Comunicados del curso', icono: Send, roles: ['rector', 'coordinador', 'docente'] },
      { href: '/academico/permisos', nombre: 'Permisos', icono: DoorOpen, roles: [...ADMINISTRATIVOS, 'docente'] },
      { href: '/academico/avisos', nombre: 'Avisos y agenda', icono: Megaphone, roles: [...ADMINISTRATIVOS, 'docente', 'orientador'] },
      { href: '/academico/pqr', nombre: 'PQR', icono: MessageSquare, roles: [...ADMINISTRATIVOS, 'docente', 'orientador'] },
    ],
  },
  {
    nombre: 'Colegio',
    secciones: [
      { href: '/academico/estudiantes', nombre: 'Estudiantes', icono: UserRound, roles: [...ADMINISTRATIVOS, 'docente'] },
      { href: '/academico/carga', nombre: 'Carga académica', icono: Users, roles: [...ADMINISTRATIVOS, 'docente'] },
      { href: '/academico/horarios', nombre: 'Horarios', icono: CalendarDays, roles: [...ADMINISTRATIVOS, 'docente'] },
      { href: '/academico/secretaria', nombre: 'Pendientes', icono: Inbox, roles: ADMINISTRATIVOS },
      { href: '/academico/certificados', nombre: 'Certificados', icono: Award, roles: ADMINISTRATIVOS },
      { href: '/academico/directorio', nombre: 'Directorio', icono: Contact, roles: [...ADMINISTRATIVOS, 'docente', 'orientador'] },
      { href: '/academico/administracion', nombre: 'Administración', icono: UserCog, roles: ['coordinador', 'secretaria'] },
    ],
  },
  { nombre: 'Configuración', secciones: [
      { href: '/academico/configuracion', nombre: 'Configuración', icono: Settings, roles: ['rector', 'coordinador'] },
      { href: '/academico/areas', nombre: 'Áreas', icono: Layers, roles: ['rector', 'coordinador'] },
    ],
  },
];

// Que asistente le toca a cada cargo (la misma regla que aplica el servidor); secretaria y orientacion aun no tienen.
const asistenteDe = (roles: readonly string[]) =>
  roles.includes('rector') || roles.includes('coordinador') ? ('direccion' as const) : roles.includes('docente') && !roles.includes('secretaria') ? ('docente' as const) : null;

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
  const grupos: GrupoMenu[] = GRUPOS.map((g) => ({
    nombre: g.nombre === 'Inicio' ? undefined : g.nombre,
    items: g.secciones.filter((x) => !x.roles || x.roles.some((r) => institucion?.roles.includes(r))),
  })).filter((g) => g.items.length > 0);

  return (
    <Estructura
      marca={{ titulo: institucion?.nombre ?? 'SOI', subtitulo: institucion ? `SOI · ${institucion.anio}` : 'Sistema de Organización Institucional', href: '/academico', logoUrl: institucion?.logo_url, color: institucion?.color }}
      grupos={grupos}
      ruta={ruta}
      activo={(href) => ruta === href}
      acciones={
        <>
          <Link href="/teacher/dashboard" className="inline-flex min-h-[44px] items-center rounded-lg border border-line-strong px-3 text-sm font-medium hover:bg-surface-2">
            Ir a aprendizaje
          </Link>
          <AccesoCorreo />
          <CambiarRol />
          <ThemeToggle porDefecto="light" />
          <LogoutButton />
        </>
      }
      aviso={institucion?.es_demo ? <p className="bg-accent/15 px-4 py-1 text-center text-xs text-fg print:hidden">Datos de prueba: todos los nombres y las notas son inventados.</p> : null}
    >
      {ruta === '/academico' && institucion?.foto_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={institucion.foto_url} alt="" className="h-28 w-full rounded-2xl object-cover print:hidden" />
      )}
      {estado === 'cargando' && <p role="status" className="text-fg-muted">Cargando…</p>}
      {estado === 'fallo' && <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">No se pudo abrir el SOI. Revisa tu conexión e intenta de nuevo.</p>}
      {estado === 'sin_colegio' && <p className="rounded-xl border border-line bg-surface p-6 text-center">Tu cuenta todavía no pertenece a ningún colegio en el SOI. Pídele acceso a la coordinación.</p>}
      {estado === 'listo' && colegio && <Contexto.Provider value={colegio}>{children}</Contexto.Provider>}
      {estado === 'listo' && asistenteDe(institucion?.roles ?? []) && (
        <>
          <div aria-hidden="true" className="h-14 print:hidden" />
          <Asistente para={asistenteDe(institucion?.roles ?? []) ?? 'docente'} />
        </>
      )}
    </Estructura>
  );
}
