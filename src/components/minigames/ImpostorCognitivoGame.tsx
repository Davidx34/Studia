'use client';
import { useState } from 'react';
import { useTonitoStore } from '@/stores/useTonitoStore';
import { useSoundFx } from '@/lib/sound/useSoundFx';
import { PixelSprite } from '@/components/pixel/PixelSprite';
import { PixelBurst, PixelStage } from '@/components/pixel/PixelUI';
import { MAGNIFIER, suspect, type Mood } from '@/components/pixel/sprites';
import { CHECK_ERROR, idList, textOrNull, type GameCheck } from './serverCheck';

interface Statement {
  id: number;
  text: string;
  // Solo en el modo del navegador: con calificacion en el servidor la afirmacion falsa NO viaja.
  is_impostor?: boolean;
}

interface GameData {
  context?: string;
  statements: Statement[];
  exposicion_del_impostor?: string;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

// Minijuego 2 del catalogo (El Impostor Cognitivo), en 8 bits: cada afirmacion la «declara» un sospechoso y uno miente.
// Un solo intento: tocar al que miente. Los sonidos de acierto y error los pone la leccion; aqui solo suena el toque.
//
// Con `check` (calificacion en el servidor) la solucion llega DESPUES de acusar.
export function ImpostorCognitivoGame({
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
  const statements = gameData.statements || [];
  const onCorrectAnswer = useTonitoStore((s) => s.onCorrectAnswer);
  const onWrongAnswer = useTonitoStore((s) => s.onWrongAnswer);
  const { play } = useSoundFx();

  const [accusedId, setAccusedId] = useState<number | null>(null);
  const [finished, setFinished] = useState<'won' | 'lost' | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo que revela el servidor (solo con `check`).
  const [revealed, setRevealed] = useState<{ impostorIds: (string | number)[]; explanation: string | null } | null>(null);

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

  async function handleAccuse(st: Statement) {
    if (locked) return;
    play('click');
    setAccusedId(st.id);
    setError(null);
    if (!check) {
      finish(st.is_impostor === true);
      return;
    }
    setChecking(true);
    const verdict = await check({ selectedId: st.id });
    setChecking(false);
    if (!verdict) {
      setAccusedId(null);
      setError(CHECK_ERROR);
      return;
    }
    setRevealed({ impostorIds: idList(verdict.reveal?.impostorIds), explanation: textOrNull(verdict.reveal?.explanation) ?? verdict.explanation ?? null });
    finish(verdict.correct);
  }

  const isImpostor = (s: Statement) => (revealed ? revealed.impostorIds.includes(s.id) : s.is_impostor === true);
  const impostorIndex = statements.findIndex(isImpostor);
  const impostor = statements[impostorIndex];
  const explanation = revealed ? revealed.explanation : gameData.exposicion_del_impostor;
  const moodOf = (st: Statement): Mood => (finished === null ? 'neutral' : isImpostor(st) ? 'villain' : 'happy');

  return (
    <div className="space-y-4">
      {gameData.context && <p className="text-fg-muted text-sm">{gameData.context}</p>}

      <PixelStage mission="Misión: detective" goal="Uno de los sospechosos miente. ¡Acusa al que dice algo falso!">
        {statements.map((st, i) => (
          <div key={st.id} className="flex flex-col items-center">
            <PixelSprite sprite={suspect(i, moodOf(st))} size={56} className={finished === null ? 'px-bob' : 'px-pop'} />
            <span className="font-mono text-xs font-bold text-on-primary bg-primary px-1.5">{LETTERS[i]}</span>
          </div>
        ))}
        <PixelSprite sprite={MAGNIFIER} size={32} className="self-center" />
      </PixelStage>

      <ul className="space-y-3">
        {statements.map((st, i) => {
          const isAccused = accusedId === st.id;
          const liar = finished !== null && isImpostor(st);
          const cleared = finished !== null && !liar;
          return (
            <li key={st.id}>
              <button
                type="button"
                onClick={() => handleAccuse(st)}
                disabled={locked}
                aria-pressed={isAccused}
                className={
                  'px-box px-btn w-full min-h-[64px] flex items-center gap-3 text-left p-3 text-sm font-medium text-fg ' +
                  (liar ? '!border-danger !bg-danger/15' : isAccused && checking ? '!border-primary !bg-primary/10' : cleared ? 'opacity-80' : '') +
                  (isAccused && finished === 'lost' ? ' px-shake' : '')
                }
              >
                <PixelSprite sprite={suspect(i, moodOf(st))} size={40} className="shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block font-mono text-xs font-bold uppercase tracking-widest text-fg-muted">
                    Sospechoso {LETTERS[i]}
                    {liar ? ' · mentía' : cleared ? ' · decía la verdad' : ''}
                    {isAccused && finished !== null ? ' · lo acusaste' : ''}
                  </span>
                  {st.text}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {checking && (
        <p className="font-mono text-sm text-fg-muted" aria-live="polite">
          Comprobando…
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}

      {finished === 'won' && (
        <div role="status" className="px-box !border-success !bg-success/10 p-4">
          <PixelBurst />
          <p className="font-mono font-bold uppercase tracking-wide text-success">¡Atrapaste al impostor!</p>
          {explanation && <p className="text-fg text-sm mt-1">{explanation}</p>}
        </div>
      )}

      {finished === 'lost' && (
        <div role="status" className="px-box !border-primary p-4">
          <p className="font-mono font-bold uppercase tracking-wide text-primary-text">{impostor ? `El impostor era el sospechoso ${LETTERS[impostorIndex]}` : 'No era el impostor'}</p>
          {impostor && <p className="text-fg text-sm mt-1">«{impostor.text}»</p>}
          {explanation && <p className="text-fg text-sm mt-1">{explanation}</p>}
        </div>
      )}
    </div>
  );
}
