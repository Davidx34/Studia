'use client';

// Un estudiante que ya tiene cuenta entra a una clase con el codigo que le da su profesor (antes solo se podia al registrarse).

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { createClient } from '@/lib/supabase/client';

export default function JoinClassForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Unirme a una clase con código
      </Button>
    );
  }

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: rpcError } = await createClient().rpc('join_classroom_by_code', { p_join_code: code.trim() });
      const joined = Array.isArray(data) ? data[0] : null;
      if (rpcError || !joined) {
        setError(rpcError?.message.includes('inválido') ? 'Ese código no existe o la clase está inactiva. Revísalo con tu profesor.' : 'No pudimos unirte a la clase. Revisa tu conexión e intenta de nuevo.');
        setBusy(false);
        return;
      }
      router.push(`/my-classes/${joined.classroom_id}`);
    } catch {
      setError('No pudimos unirte a la clase. Revisa tu conexión e intenta de nuevo.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={join} className="space-y-3">
      <Field label="Código de la clase" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} error={error} maxLength={12} autoCapitalize="characters" autoComplete="off" autoFocus />
      <Button type="submit" loading={busy} disabled={!code.trim()}>
        Unirme
      </Button>
    </form>
  );
}
