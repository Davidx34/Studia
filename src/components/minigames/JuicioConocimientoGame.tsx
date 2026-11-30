'use client';
import { useState } from 'react';
import { useTonitoStore } from '@/stores/useTonitoStore';
import { useSoundFx } from '@/lib/sound/useSoundFx';
import { PixelResult } from '@/components/pixel/PixelUI';
import { CHECK_ERROR, textOrNull, type GameCheck } from './serverCheck';

interface Paragraph {
  paragraph_id: number;
  text: string;
}

interface GameData {
  case_file: string;
  expert_testimony: Paragraph[];
  // Solo en el modo del navegador: con calificacion en el servidor el parrafo culpable NO viaja.
  guilty_paragraph_id?: number;
  verdict_explanation?: string;
  cross_examination_tip?: string;
}

// Minijuego 6 del catalogo (El Juicio al Conocimiento): un testimonio en
// parrafos numerados donde uno contiene un error conceptual sutil. El
// estudiante debe objetar (tocar) el parrafo correcto. Incluye una pista
// opcional, igual que El Descifrador.
//
// Con `check` (calificacion en el servidor) la solucion llega DESPUES de objetar.
export function JuicioConocimientoGame({
  gameData,
  disabled,
  onComplete,
  check,
}: {
  gameData: GameData;
  disabled: boolean;
  onComplete: (correct: boolean) => void;
  check?: GameCheck;
}) {
  const paragraphs = gameData.expert_testimony || [];
  const onCorrectAnswer = useTonitoStore((s) => s.onCorrectAnswer);
  const onWrongAnswer = useTonitoStore((s) => s.onWrongAnswer);

  const { play } = useSoundFx();
  const [accusedId, setAccusedId] = useState<number | null>(null);
  const [finished, setFinished] = useState<'won' | 'lost' | null>(null);
  const [tipShown, setTipShown] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<{ guiltyParagraphId: number | null; explanation: string | null } | null>(null);

  const locked = disabled || finished !== null || checking;

  function finish(correct: boolean) {
    if (correct) {
      onCorrectAnswer();
      setFinished('won');
    } else {
      onWrongAnswer();
      setFinished('lost');
    }
    onComplete(correct);
  }

  async function handleObject(p: Paragraph) {
    if (locked) return;
    play('click');
    setAccusedId(p.paragraph_id);
    setError(null);
    if (!check) {
      finish(p.paragraph_id === gameData.guilty_paragraph_id);
      return;
    }
    setChecking(true);
    const verdict = await check({ selectedParagraphId: p.paragraph_id });
    setChecking(false);
    if (!verdict) {
      setAccusedId(null);
      setError(CHECK_ERROR);
      return;
    }
    const g = verdict.reveal?.guiltyParagraphId;
    setRevealed({ guiltyParagraphId: typeof g === 'number' ? g : null, explanation: textOrNull(verdict.reveal?.explanation) ?? verdict.explanation ?? null });
    finish(verdict.correct);
  }

  const guiltyId = revealed ? revealed.guiltyParagraphId : (gameData.guilty_paragraph_id ?? null);
  const explanation = revealed ? revealed.explanation : gameData.verdict_explanation;

  return (
    <div className="space-y-4">
      <p className="px-title text-accent-text">El Juicio al Conocimiento</p>
      <p className="text-fg-muted text-sm">{gameData.case_file}</p>

      {gameData.cross_examination_tip && (
        <div>
          {!tipShown ? (
            <button
              onClick={() => setTipShown(true)}
              disabled={locked}
              type="button"
              className="px-box px-btn min-h-[44px] px-3 text-accent-text text-xs font-bold disabled:opacity-40"
            >
              Pista del fiscal
            </button>
          ) : (
            <p className="px-box text-xs text-fg px-3 py-2">
              {gameData.cross_examination_tip}
            </p>
          )}
        </div>
      )}

      <div className="space-y-2">
        {paragraphs.map((p) => {
          const isAccused = accusedId === p.paragraph_id;
          const revealAsGuilty = finished !== null && guiltyId !== null && p.paragraph_id === guiltyId;
          return (
            <button
              key={p.paragraph_id}
              onClick={() => handleObject(p)}
              disabled={locked}
              type="button"
              className={
                'px-box px-btn w-full text-left p-4 text-sm font-medium text-fg ' +
                (revealAsGuilty
                  ? 'px-wrong'
                  : isAccused
                  ? finished === 'won'
                    ? 'px-right'
                    : finished === 'lost'
                    ? 'px-wrong px-shake'
                    : 'px-picked'
                  : finished !== null
                  ? 'opacity-70'
                  : '')
              }
            >
              <span className="font-mono text-xs text-primary-text mr-2">§{p.paragraph_id}</span>
              {p.text}
              {revealAsGuilty && <span className="px-title block mt-1 text-danger">Aquí estaba el error</span>}
              {finished !== null && isAccused && <span className="px-title block mt-1 text-fg-muted">Tu objeción</span>}
            </button>
          );
        })}
      </div>

      {checking && <p className="font-mono text-sm text-fg-muted" aria-live="polite">Comprobando…</p>}
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}

      {finished && (
        <PixelResult won={finished === 'won'} title={finished === 'won' ? '¡Objeción sostenida!' : `El fraude estaba en el párrafo §${guiltyId}`}>
          {explanation && <p className="text-sm mt-1 text-fg">{explanation}</p>}
        </PixelResult>
      )}
    </div>
  );
}
