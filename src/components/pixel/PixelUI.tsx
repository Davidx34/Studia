// Marco comun de los juegos de 8 bits: escena con cielo y suelo, cartel de mision y lluvia de estrellas al ganar. Los estilos viven en globals.css (.px-*).
import type { ReactNode } from 'react';
import { PixelSprite } from './PixelSprite';
import { STAR } from './sprites';

export function PixelStage({ mission, goal, children }: { mission: string; goal: string; children: ReactNode }) {
  return (
    <div className="px-box overflow-hidden">
      <div className="px-scene flex flex-wrap items-end justify-center gap-4 px-3 pt-3">{children}</div>
      <div className="px-ground" aria-hidden="true" />
      <div className="px-3 py-2">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-primary-text">{mission}</p>
        <p className="text-sm font-semibold text-fg">{goal}</p>
      </div>
    </div>
  );
}

// Posiciones fijas: la celebracion se ve igual en el servidor y en el navegador.
const STARS = [8, 22, 37, 50, 63, 78, 92];

export function PixelBurst() {
  return (
    <div aria-hidden="true" className="px-burst">
      {STARS.map((left, i) => (
        <span key={left} style={{ left: `${left}%`, animationDelay: `${(i % 3) * 120}ms` }}>
          <PixelSprite sprite={STAR} size={i % 2 ? 14 : 20} />
        </span>
      ))}
    </div>
  );
}

/** Resultado de una mision: se dice con texto; las estrellas son solo adorno. */
export function PixelResult({ won, title, children }: { won: boolean; title: string; children?: ReactNode }) {
  return (
    <div role="status" className={`px-box p-4 ${won ? 'px-right' : 'px-picked'}`}>
      {won && <PixelBurst />}
      <p className={`px-title ${won ? 'text-success' : 'text-primary-text'}`}>{title}</p>
      {children}
    </div>
  );
}
