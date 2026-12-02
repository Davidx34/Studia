'use client';

// Enlaces del colegio en el panel de aprendizaje: «Mi colegio» (si es estudiante del colegio) y el portal de familias (si es acudiente).
// Si la cuenta no tiene ninguno, o falla la consulta, no muestra nada.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { cargarMisRoles, opcionesIngreso, type Opcion } from '@/lib/academico/roles';

const CLAVES: Opcion['clave'][] = ['estudiante_academico', 'familia'];

export function EnlaceFamilia() {
  const [enlaces, setEnlaces] = useState<Opcion[]>([]);
  useEffect(() => {
    cargarMisRoles().then((m) => setEnlaces(opcionesIngreso(m).filter((o) => CLAVES.includes(o.clave)))).catch(() => setEnlaces([]));
  }, []);
  if (enlaces.length === 0) return null;
  return (
    <div className="mx-auto mb-4 max-w-3xl space-y-2">
      {enlaces.map((o) => (
        <Link key={o.clave} href={o.href} className="flex min-h-[44px] items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-sm font-semibold hover:bg-surface-2">
          <span className="mr-auto">{o.titulo}: <span className="font-normal text-fg-muted">{o.detalle}</span></span>
          <span aria-hidden="true">→</span>
        </Link>
      ))}
    </div>
  );
}
