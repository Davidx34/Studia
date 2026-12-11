'use client';

import { usePathname } from 'next/navigation';
import { BookOpen, ClipboardList, Home, Users } from 'lucide-react';
import { LogoutButton } from '@/components/LogoutButton';
import { AccesoCorreo } from '@/components/correo/AccesoCorreo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Estructura, type GrupoMenu } from '@/components/soi/Estructura';
import { useColegio } from '@/components/colegio/Colegio';

const GRUPOS: GrupoMenu[] = [
  {
    nombre: 'Aprendizaje',
    items: [
      { href: '/teacher/dashboard', nombre: 'Inicio', icono: Home },
      { href: '/teacher/classrooms', nombre: 'Mis clases', icono: BookOpen },
      { href: '/teacher/students', nombre: 'Estudiantes', icono: Users },
    ],
  },
  { nombre: 'Colegio', items: [{ href: '/academico', nombre: 'SOI', icono: ClipboardList }] },
];

export interface TeacherShellUser {
  email?: string | null;
  name?: string | null;
}

// Marco de todas las pantallas del profesor: la estructura comun de los adultos (menu lateral en pantallas grandes, boton de menu en el movil).
export function TeacherShell({ user, children, pathname: pathnameProp }: { user: TeacherShellUser | null; children: React.ReactNode; pathname?: string }) {
  const fromRouter = usePathname();
  const pathname = pathnameProp ?? fromRouter ?? '';
  const colegio = useColegio();

  return (
    <Estructura
      marca={{ titulo: colegio?.nombre ?? 'Stud.ia', subtitulo: colegio ? 'Stud.ia · Profesor' : 'Aprendizaje · Profesor', href: '/teacher/dashboard', logoUrl: colegio?.logo_url }}
      grupos={GRUPOS}
      ruta={pathname}
      activo={(href) => pathname === href || pathname.startsWith(href + '/')}
      acciones={
        <>
          <AccesoCorreo />
          <ThemeToggle porDefecto="light" />
          <LogoutButton />
        </>
      }
      pie={
        <>
          <p className="text-sm font-medium text-side-strong">{user?.name}</p>
          <p className="break-words">{user?.email}</p>
        </>
      }
    >
      {children}
    </Estructura>
  );
}
