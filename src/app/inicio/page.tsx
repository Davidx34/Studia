'use client';

// Despues de ingresar: si la cuenta tiene un solo rol, va directo; si tiene varios, elige con cual entrar.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { LogoutButton } from '@/components/LogoutButton';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { categoria } from '@/lib/academico/colores';
import { useColegio } from '@/components/colegio/Colegio';
import { cargarMisRoles, destinoPorPerfil, destinoUnico, opcionesIngreso, type MisRoles } from '@/lib/academico/roles';

export default function InicioPage() {
  const router = useRouter();
  const colegio = useColegio();
  const [roles, setRoles] = useState<MisRoles | null>(null);
  const [mensaje, setMensaje] = useState('');

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const m = await cargarMisRoles();
        if (!vivo) return;
        const unico = destinoUnico(m);
        if (unico) return router.replace(unico);
        setRoles(m);
      } catch {
        // Si no se pueden consultar los roles, se entra como siempre: segun el perfil de la cuenta.
        const cliente = createClient();
        const { data: { user } } = await cliente.auth.getUser();
        if (!user) return router.replace('/login');
        const { data: perfil } = await cliente.from('profiles').select('role').eq('id', user.id).single();
        if (vivo) router.replace(destinoPorPerfil((perfil as { role?: string } | null)?.role));
      }
    })();
    return () => {
      vivo = false;
    };
  }, [router]);

  const opciones = roles ? opcionesIngreso(roles) : [];
  return (
    <div className="theme-scope min-h-dvh bg-bg text-fg">
      <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3">
        <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-lg font-bold text-on-primary">S</span>
        <p className="mr-auto flex items-center gap-2 text-lg font-bold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {colegio?.logo_url && <img src={colegio.logo_url} alt="" className="h-10 w-10 object-contain" />}
          {colegio?.nombre ?? 'Stud.ia'}
        </p>
        <ThemeToggle />
        <LogoutButton />
      </header>
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        {!roles && <p role="status" className="text-fg-muted">{mensaje || 'Entrando…'}</p>}
        {roles && (
          <>
            <h1 className="text-2xl font-bold">{roles.nombre ? `Hola, ${roles.nombre.split(' ')[0]}` : 'Hola'}</h1>
            <p className="text-sm text-fg-muted">{opciones.length > 0 ? 'Tu cuenta tiene más de una función. ¿Con cuál quieres entrar?' : 'Tu cuenta todavía no tiene una función asignada. Pide acceso al colegio.'}</p>
            <ul className="space-y-3">
              {opciones.map((o, i) => (
                <li key={o.clave}>
                  <Link href={o.href} className={`block min-h-[44px] rounded-2xl border bg-surface p-4 hover:bg-surface-2 ${categoria(i).borde}`}>
                    <p className={`font-bold ${categoria(i).texto}`}>{o.titulo}</p>
                    <p className="text-sm text-fg-muted">{o.detalle}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </div>
  );
}
