'use client';

import { useState } from 'react';
import { MAX_TEACHER_REASON } from '@/lib/aiLearning/errorTaxonomy';

// Casilla de motivo (opcional) al rechazar o retirar: lo que se escriba vuelve al generador de preguntas de la clase.
export default function RejectReason({ id, confirmLabel, busy, onConfirm, onCancel }: { id: string; confirmLabel: string; busy: boolean; onConfirm: (reason: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(reason);
      }}
    >
      <label htmlFor={`motivo-${id}`} className="block text-xs font-medium text-fg">
        ¿Por qué la rechazas? (opcional)
      </label>
      <input
        id={`motivo-${id}`}
        type="text"
        autoFocus
        autoComplete="off"
        maxLength={MAX_TEACHER_REASON}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        aria-describedby={`motivo-ayuda-${id}`}
        className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-fg"
      />
      <p id={`motivo-ayuda-${id}`} className="text-xs text-fg-muted">
        La IA lo tendrá en cuenta al generar nuevas preguntas de esta clase.
      </p>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-medium bg-danger/15 text-danger border border-danger/30 hover:bg-danger/25 disabled:opacity-50 transition">
          {confirmLabel}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="px-3 py-1.5 rounded-lg text-xs border border-line text-fg-muted hover:text-fg disabled:opacity-50 transition">
          Cancelar
        </button>
      </div>
    </form>
  );
}
