import Link from 'next/link';
import { ChevronRight, ClipboardCheck, FileWarning, LifeBuoy, Moon, TrendingDown, type LucideIcon } from 'lucide-react';
import type { Alert, AlertKind } from '@/lib/teacher/attention';

const ICONS: Record<AlertKind, LucideIcon> = { review: ClipboardCheck, topic: TrendingDown, struggling: LifeBuoy, inactive: Moon, material: FileWarning };

// Cada aviso muestra el dato que lo sustenta; el detalle (nombres o preguntas) se despliega.
export default function AlertList({ alerts, showClass }: { alerts: Alert[]; showClass: boolean }) {
  return (
    <ul className="space-y-3">
      {alerts.map((a) => {
        const Icon = ICONS[a.kind];
        return (
          <li key={a.id} className="rounded-2xl border border-line bg-surface shadow-card p-4">
            <div className="flex flex-wrap items-start gap-3">
              <span className="grid place-items-center w-10 h-10 rounded-xl bg-accent/15 border border-accent/30 shrink-0">
                <Icon aria-hidden="true" className="w-5 h-5 text-accent-text" />
              </span>
              <div className="flex-1 min-w-[12rem]">
                {showClass && <p className="text-xs text-fg-muted">{a.className}</p>}
                <h3 className="text-sm font-semibold text-fg">{a.title}</h3>
                <p className="text-sm text-fg-muted">{a.evidence}</p>
              </div>
              <Link href={a.href} className="inline-flex min-h-[44px] items-center gap-1 px-3 rounded-lg border border-line-strong bg-surface-2 text-sm font-semibold text-fg transition hover:border-primary/50 motion-reduce:transition-none">
                {a.action} <ChevronRight aria-hidden="true" className="w-4 h-4" />
              </Link>
            </div>

            {a.items.length > 0 && (
              <details className="mt-2">
                <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-sm font-semibold text-primary-text">
                  {a.kind === 'topic' ? 'Ver las preguntas más falladas' : 'Ver quiénes son'}
                </summary>
                <ul className="divide-y divide-line">
                  {a.items.map((item, i) => (
                    <li key={`${a.id}:${i}`} className="flex flex-wrap items-baseline gap-x-3 py-2 text-sm">
                      {item.href ? (
                        <Link href={item.href} className="flex-1 min-w-0 text-fg underline-offset-2 hover:underline">
                          {item.label}
                        </Link>
                      ) : (
                        <span className="flex-1 min-w-0 text-fg">{item.label}</span>
                      )}
                      {item.detail && <span className="text-xs text-fg-muted">{item.detail}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
