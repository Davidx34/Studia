'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, FolderOpen, Map, ClipboardCheck, BarChart3, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { activeSlug, classPath, groupOf, CLASS_GROUPS, type GroupId } from '@/lib/teacher/classNav';

const ICONS: Record<GroupId, LucideIcon> = {
  resumen: LayoutDashboard,
  preparar: FolderOpen,
  planear: Map,
  revisar: ClipboardCheck,
  seguir: BarChart3,
  ajustes: SlidersHorizontal,
};

// Dos niveles: arriba las etapas en orden (los ajustes de la IA quedan aparte, a la derecha); abajo las secciones de la etapa abierta. Todo se acomoda en varias filas: nunca hay que desplazarse de lado.
export default function ClassroomTabs({ classroomId, pendingReview = 0 }: { classroomId: string; pendingReview?: number }) {
  const slug = activeSlug(usePathname(), classroomId);
  const current = groupOf(slug);

  return (
    <div className="space-y-2">
      <nav aria-label="Etapas de la clase" className="flex flex-wrap items-center gap-2">
        {CLASS_GROUPS.map((group) => {
          const Icon = ICONS[group.id];
          const isActive = current?.id === group.id;
          const pending = group.id === 'revisar' ? pendingReview : 0;
          return (
            <Link
              key={group.id}
              href={classPath(classroomId, group.sections[0].slug)}
              aria-current={isActive ? 'true' : undefined}
              className={`inline-flex min-h-[44px] items-center gap-2 px-3.5 rounded-xl border text-sm font-semibold whitespace-nowrap transition motion-reduce:transition-none ${
                group.id === 'ajustes' ? 'sm:ml-auto' : ''
              } ${isActive ? 'bg-primary text-on-primary border-primary' : 'bg-surface border-line text-fg-muted hover:text-fg hover:border-line-strong'}`}
            >
              {group.step && (
                <span aria-hidden="true" className={`grid place-items-center w-5 h-5 rounded-full text-[11px] font-bold ${isActive ? 'bg-on-primary/20' : 'bg-surface-2 border border-line-strong'}`}>
                  {group.step}
                </span>
              )}
              <Icon aria-hidden="true" className="w-4 h-4" />
              {group.label}
              {pending > 0 && (
                <span className="min-w-[1.25rem] px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none text-center bg-warning/20 border border-warning/40 text-fg">
                  {pending > 99 ? '99+' : pending}
                  <span className="sr-only"> por revisar</span>
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {current && current.sections.length > 1 && (
        <nav aria-label={`Secciones de ${current.label}`} className="flex flex-wrap gap-1 border-b border-line-strong">
          {current.sections.map((s) => {
            const isActive = s.slug === slug;
            return (
              <Link
                key={s.slug}
                href={classPath(classroomId, s.slug)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex min-h-[44px] items-center px-4 text-sm font-medium border-b-2 whitespace-nowrap transition motion-reduce:transition-none ${
                  isActive ? 'border-primary text-primary-text' : 'border-transparent text-fg-muted hover:text-fg'
                }`}
              >
                {s.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
