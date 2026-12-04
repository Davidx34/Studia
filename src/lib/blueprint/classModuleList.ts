// En que orden y con que candado salen los modulos en la pantalla de la clase. Codigo puro.
//
// Con un plan publicado manda el PLAN (la misma cuenta del recorrido y del servidor al abrir la leccion): antes la pantalla usaba el orden del mapa y podia mostrar «Disponible» un
// modulo que el servidor negaba. Los modulos que el plan no enlaza van al final, con la regla de sus prerrequisitos (la de legacyGate). Sin plan, la pantalla sigue como estaba.

import { isMastered } from '@/lib/progress/mastery';
import { prerequisiteIds } from './legacyGate';
import type { CourseView } from './studentView';

export interface ClassModuleItem<M> {
  module: M;
  locked: boolean;
  completed: boolean;
  // Por que esta bloqueado (null si no lo esta).
  lockHint: string | null;
}

type Progress = { status?: string | null; best_score?: number | string | null };

const PREVIOUS = 'Completa el módulo anterior para desbloquearlo.';

export function classModuleList<M extends { id: string; title?: string | null; prerequisites?: unknown }>(args: {
  modules: readonly M[]; // en el orden del mapa
  progress: ReadonlyMap<string, Progress>;
  // null = sin plan publicado (o no se pudo leer). scoresAvailable = false: no se leyeron los intentos, el servidor no bloquea y la pantalla tampoco.
  plan: { view: CourseView; scoresAvailable: boolean } | null;
}): ClassModuleItem<M>[] {
  const { modules, progress, plan } = args;
  const item = (module: M, locked: boolean, completed: boolean, hint = PREVIOUS): ClassModuleItem<M> => ({ module, locked, completed, lockHint: locked ? hint : null });

  if (!plan) return modules.map((m, i) => item(m, i > 0 && !isMastered(progress.get(modules[i - 1].id)), isMastered(progress.get(m.id))));

  const byId = new Map(modules.map((m) => [m.id, m]));
  const placed = new Set<string>();
  const out: ClassModuleItem<M>[] = [];
  // El aviso nombra el modulo como lo llama SU TARJETA, no como lo llama el plan: si no, el estudiante no sabe cual es.
  const { next } = plan.view;
  const nextNode = plan.view.periods.flatMap((p) => p.modules).find((n) => n.nodeId === next.nodeId);
  const cardTitle = nextNode?.moduleId ? byId.get(nextNode.moduleId)?.title : null;
  const hint = nextNode && cardTitle ? next.text.replace(`«${nextNode.title}»`, () => `«${cardTitle}»`) : next.text;
  for (const p of plan.view.periods) {
    for (const node of p.modules) {
      const m = node.moduleId ? byId.get(node.moduleId) : undefined;
      if (!m || placed.has(m.id)) continue;
      placed.add(m.id);
      const completed = plan.scoresAvailable ? node.state === 'mastered' : isMastered(progress.get(m.id));
      out.push(item(m, plan.scoresAvailable && node.state === 'locked', completed, hint));
    }
  }
  for (const m of modules) {
    if (placed.has(m.id)) continue;
    const own = progress.get(m.id);
    const started = own?.status === 'in_progress' || own?.status === 'completed';
    const locked = !started && prerequisiteIds(m.prerequisites).some((id) => id !== m.id && !(Number(progress.get(id)?.best_score ?? 0) >= 100));
    out.push(item(m, locked, isMastered(own)));
  }
  return out;
}
