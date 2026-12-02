// Roles de una cuenta y a donde lleva cada uno. Una cuenta puede tener varios (docente y acudiente, por ejemplo): elige con cual entrar.
import { createClient } from '@/lib/supabase/client';

export type Rol = 'rector' | 'coordinador' | 'docente' | 'secretaria' | 'orientador' | 'estudiante' | 'acudiente';

export interface MisRoles {
  /** Rol de la app de aprendizaje. */
  perfil: 'student' | 'teacher' | 'admin' | null;
  nombre: string | null;
  roles: { rol: Rol; institucion: string; colegio: string }[];
}

export interface Opcion {
  clave: 'academico' | 'familia' | 'estudiante_academico' | 'aprendizaje_docente' | 'aprendizaje_estudiante';
  titulo: string;
  detalle: string;
  href: string;
}

export const NOMBRE_ROL: Record<Rol, string> = {
  rector: 'Rector',
  coordinador: 'Coordinador',
  docente: 'Docente',
  secretaria: 'Secretaría',
  orientador: 'Orientador',
  estudiante: 'Estudiante',
  acudiente: 'Acudiente',
};

const PERSONAL: readonly Rol[] = ['rector', 'coordinador', 'secretaria', 'orientador', 'docente'];

/** Cuenta que solo es acudiente: debe quedarse en el portal de familias y no usar la plataforma de estudiante ni de docente. */
export function esSoloAcudiente(m: MisRoles): boolean {
  const tiene = (r: Rol) => m.roles.some((x) => x.rol === r);
  return tiene('acudiente') && !tiene('estudiante') && !PERSONAL.some(tiene) && m.perfil !== 'teacher';
}

/** Las entradas disponibles, en orden fijo: control academico, familias, mi colegio (estudiante), aprendizaje de docente, aprendizaje de estudiante. */
export function opcionesIngreso(m: MisRoles): Opcion[] {
  const out: Opcion[] = [];
  const personal = m.roles.filter((r) => PERSONAL.includes(r.rol));
  if (personal.length > 0) {
    const colegios = Array.from(new Set(personal.map((r) => r.colegio)));
    out.push({
      clave: 'academico',
      titulo: 'Control académico',
      detalle: colegios.map((c) => `${c}: ${personal.filter((r) => r.colegio === c).map((r) => NOMBRE_ROL[r.rol]).join(', ')}`).join(' · '),
      href: '/academico',
    });
  }
  const acudiente = m.roles.filter((r) => r.rol === 'acudiente');
  if (acudiente.length > 0) {
    out.push({ clave: 'familia', titulo: 'Portal de familias', detalle: `Acudiente en ${Array.from(new Set(acudiente.map((r) => r.colegio))).join(', ')}`, href: '/familia' });
  }
  if (m.roles.some((r) => r.rol === 'estudiante')) {
    out.push({ clave: 'estudiante_academico', titulo: 'Mi colegio', detalle: 'Mis notas, mi desempeño, mi horario y los avisos', href: '/estudiante' });
  }
  if (m.perfil === 'teacher') {
    out.push({ clave: 'aprendizaje_docente', titulo: 'Aprendizaje · docente', detalle: 'Tus clases, contenidos y estudiantes en Stud.ia', href: '/teacher/dashboard' });
  } else if (m.perfil !== null && !esSoloAcudiente(m)) {
    const est = m.roles.some((r) => r.rol === 'estudiante');
    out.push({ clave: 'aprendizaje_estudiante', titulo: 'Aprendizaje · estudiante', detalle: est ? 'Tu plataforma de estudio en Stud.ia' : 'Tus clases y tu progreso en Stud.ia', href: '/dashboard' });
  }
  return out;
}

/** Si solo hay una entrada, a donde ir sin preguntar. */
export function destinoUnico(m: MisRoles): string | null {
  const o = opcionesIngreso(m);
  return o.length === 1 ? o[0].href : null;
}

/** Destino cuando no se pudo consultar los roles: el de siempre, segun el perfil. */
export const destinoPorPerfil = (perfil: string | null | undefined): string => (perfil === 'teacher' ? '/teacher/dashboard' : '/dashboard');

type Rpc = (nombre: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

export async function cargarMisRoles(): Promise<MisRoles> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc('escolar_mis_roles');
  if (error) throw new Error(error.message);
  return data as MisRoles;
}
