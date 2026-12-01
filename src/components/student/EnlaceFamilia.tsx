'use client';

// Aviso con enlace al portal de familias, solo para cuentas vinculadas como acudiente de algun estudiante. Si no lo son (o falla), no muestra nada.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { cargarHijos } from '@/lib/academico/familia';

export function EnlaceFamilia() {
  const [n, setN] = useState(0);
  useEffect(() => {
    cargarHijos().then((h) => setN(h.length)).catch(() => setN(0));
  }, []);
  if (n === 0) return null;
  return (
    <Link href="/familia" className="mx-auto mb-4 flex min-h-[44px] max-w-3xl items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-sm font-semibold hover:bg-surface-2">
      <span className="mr-auto">Eres acudiente de {n === 1 ? 'un estudiante' : `${n} estudiantes`}: abre el portal de familias</span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}
