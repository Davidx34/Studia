'use client';

// Bandeja de secretaria: lo que esta esperando a alguien, con el enlace para resolverlo.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { cargarPendientes, type Pendientes } from '@/lib/academico/secretaria';
import { useColegio } from '../Marco';

const TARJETAS: { clave: keyof Pendientes; titulo: string; href: string; color: string }[] = [
  { clave: 'permisos', titulo: 'Permisos por resolver', href: '/academico/permisos', color: 'text-cat3' },
  { clave: 'pqr_abiertas', titulo: 'PQR abiertas', href: '/academico/pqr', color: 'text-cat1' },
  { clave: 'pqr_vencidas', titulo: 'PQR vencidas', href: '/academico/pqr', color: 'text-danger' },
  { clave: 'citaciones_sin_respuesta', titulo: 'Citaciones sin respuesta', href: '/academico/citaciones', color: 'text-cat4' },
  { clave: 'citaciones_no_pueden', titulo: 'Familias que no pueden asistir', href: '/academico/citaciones', color: 'text-cat5' },
  { clave: 'sin_acudiente', titulo: 'Estudiantes sin acudiente', href: '/academico/estudiantes', color: 'text-cat2' },
  { clave: 'sin_documento', titulo: 'Estudiantes sin documento', href: '/academico/estudiantes', color: 'text-cat6' },
  { clave: 'cursos_sin_docente', titulo: 'Cursos sin docente', href: '/academico/carga', color: 'text-cat3' },
];

export default function SecretariaPage() {
  const { institucion } = useColegio();
  const [d, setD] = useState<Pendientes | null>(null);
  const [fallo, setFallo] = useState('');

  useEffect(() => {
    cargarPendientes(institucion.id)
      .then(setD)
      .catch((e: { code?: string }) => setFallo(e.code === '42501' ? 'La bandeja la ven rectoría, secretaría y coordinación.' : 'No se pudo cargar. Revisa tu conexión.'));
  }, [institucion.id]);

  if (!d) return <p role="status" className="rounded-xl border border-line bg-surface p-4">{fallo || 'Cargando…'}</p>;
  return (
    <>
      <h1 className="text-2xl font-bold">Pendientes</h1>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {TARJETAS.map((t) => (
          <li key={t.clave}>
            <Link href={t.href} className="block min-h-[44px] rounded-2xl border border-line bg-surface p-4 hover:bg-surface-2">
              <span className="block text-xs text-fg-muted">{t.titulo}</span>
              <span className={`block text-3xl font-bold tabular-nums ${d[t.clave] > 0 ? t.color : 'text-fg-muted'}`}>{d[t.clave]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
