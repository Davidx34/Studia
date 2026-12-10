'use client';

// Colegio de la cuenta que abrio la app. Se guarda en el navegador para ambientar sin parpadeo en la siguiente visita.
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { estilosColegio, type Colegio } from '@/lib/colegio/tema';

const CLAVE = 'studia-colegio';
type Guardado = { usuario: string; colegio: Colegio | null };

const leer = (usuario: string): Colegio | null => {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Guardado | null;
    return g?.usuario === usuario ? g.colegio : null;
  } catch {
    return null;
  }
};

let actual: Colegio | null = null;
let iniciado = false;
const oyentes = new Set<(c: Colegio | null) => void>();
const publicar = (c: Colegio | null) => {
  actual = c;
  oyentes.forEach((f) => f(c));
};

function iniciar() {
  if (iniciado) return;
  iniciado = true;
  try {
    const cliente = createClient();
    const rpc = cliente.rpc.bind(cliente) as unknown as (n: string) => PromiseLike<{ data: unknown; error: unknown }>;
    let usuario: string | null | undefined;
    cliente.auth.onAuthStateChange((_evento, sesion) => {
      const nuevo = sesion?.user.id ?? null;
      if (nuevo === usuario) return;
      usuario = nuevo;
      if (!nuevo) return publicar(null);
      publicar(leer(nuevo));
      // Fuera del aviso de sesion: consultar dentro de el bloquea al cliente de Supabase.
      setTimeout(async () => {
        const { data, error } = await rpc('escolar_mi_colegio');
        if (error || usuario !== nuevo) return;
        const colegio = (data as Colegio | null) ?? null;
        localStorage.setItem(CLAVE, JSON.stringify({ usuario: nuevo, colegio } satisfies Guardado));
        publicar(colegio);
      }, 0);
    });
  } catch {
    // Sin cliente (pruebas o variables ausentes) la app queda con su aspecto normal.
  }
}

export function useColegio(): Colegio | null {
  const [colegio, setColegio] = useState<Colegio | null>(null);
  useEffect(() => {
    iniciar();
    setColegio(actual);
    oyentes.add(setColegio);
    return () => {
      oyentes.delete(setColegio);
    };
  }, []);
  return colegio;
}

export function AmbienteColegio() {
  const css = estilosColegio(useColegio());
  return css ? <style>{css}</style> : null;
}
