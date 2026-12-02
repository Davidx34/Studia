'use client';

// Enlace «Cambiar de rol»: solo aparece si la cuenta tiene mas de una entrada. Si no se puede consultar, no muestra nada.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { cargarMisRoles, opcionesIngreso } from '@/lib/academico/roles';

export function CambiarRol() {
  const [varios, setVarios] = useState(false);
  useEffect(() => {
    cargarMisRoles().then((m) => setVarios(opcionesIngreso(m).length > 1)).catch(() => setVarios(false));
  }, []);
  if (!varios) return null;
  return (
    <Link href="/inicio" className="inline-flex min-h-[44px] items-center rounded-xl border border-line-strong px-4 text-sm font-medium hover:bg-surface-2">
      Cambiar de rol
    </Link>
  );
}
