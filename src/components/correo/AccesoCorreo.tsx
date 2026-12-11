'use client';

// Boton del correo del colegio con los mensajes sin leer. Si la cuenta o la base no tienen correo, no aparece.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Mail } from 'lucide-react';
import { contarSinLeer } from '@/lib/correo/correo';

export function AccesoCorreo({ className = '' }: { className?: string }) {
  const [sinLeer, setSinLeer] = useState<number | null>(null);
  useEffect(() => {
    const ver = () => {
      try {
        Promise.resolve(contarSinLeer()).then((n) => setSinLeer(typeof n === 'number' ? n : null)).catch(() => setSinLeer(null));
      } catch {
        setSinLeer(null);
      }
    };
    ver();
    const reloj = setInterval(() => document.visibilityState === 'visible' && ver(), 90_000);
    return () => clearInterval(reloj);
  }, []);
  if (sinLeer === null) return null;
  return (
    <Link href="/correo" aria-label={sinLeer ? `Correo: ${sinLeer} sin leer` : 'Correo'} className={`relative inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line-strong px-3 text-sm font-medium hover:bg-surface-2 ${className}`}>
      <Mail aria-hidden="true" size={16} />
      <span className="hidden sm:inline">Correo</span>
      {sinLeer > 0 && <span aria-hidden="true" className="rounded-full bg-primary px-1.5 text-xs font-semibold text-on-primary">{sinLeer > 99 ? '99+' : sinLeer}</span>}
    </Link>
  );
}
