import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ claim: 'claimed', built: 0 }));
vi.mock('./build', () => ({
  claimMemory: async () => ({ state: h.claim }),
  runMemoryBuild: async () => {
    h.built++;
  },
}));

vi.mock('./global', () => ({ contributeToGlobal: async () => {} }));

import { buildQueuedClass, takeDueClass } from './auto';
import { isMachineApi } from '../auth/routes';

function fakeDb(results: Record<string, unknown>) {
  const log: string[] = [];
  const from = (table: string) => {
    let op = 'select';
    const q: any = new Proxy(
      {},
      {
        get(_t, p: string) {
          if (p === 'then') return (ok: (v: unknown) => unknown) => ok({ data: results[`${table}.${op}`] ?? null });
          return (...args: unknown[]) => {
            if (p === 'update' || p === 'delete') op = p;
            log.push(`${table}.${p}:${args.map((a) => JSON.stringify(a)).join(',')}`);
            return q;
          };
        },
      }
    );
    return q;
  };
  return { db: { from }, log };
}

const call = (async () => null) as any;
const item = { classroomId: 'c1', lease: 'L1' };

describe('memoria automatica', () => {
  beforeEach(() => {
    h.claim = 'claimed';
    h.built = 0;
  });

  it('sin nada vencido no toma nada; si otro se adelanta tampoco', async () => {
    expect(await takeDueClass(fakeDb({}).db)).toBeNull();
    const lost = fakeDb({ 'class_memory_queue.select': [{ classroom_id: 'c1', due_at: 'D', attempts: 0 }], 'class_memory_queue.update': [] });
    expect(await takeDueClass(lost.db)).toBeNull();
  });

  it('completa: sale de la cola solo si nadie interactuo mientras tanto (mismo due_at)', async () => {
    const { db, log } = fakeDb({ 'class_memory.select': { status: 'ready', stats: { incomplete: false } } });
    expect(await buildQueuedClass(db, item, call)).toBe('done');
    expect(log).toContain('class_memory_queue.delete:');
    expect(log).toContain('class_memory_queue.eq:"due_at","L1"');
  });

  it('incompleta u ocupada: se reintenta, no se borra', async () => {
    const partial = fakeDb({ 'class_memory.select': { status: 'ready', stats: { incomplete: true } } });
    expect(await buildQueuedClass(partial.db, item, call)).toBe('retry');
    h.claim = 'busy';
    h.built = 0;
    const busy = fakeDb({});
    expect(await buildQueuedClass(busy.db, item, call)).toBe('retry');
    expect(h.built).toBe(0);
    expect(busy.log.join()).not.toContain('delete');
  });

  it('solo esa ruta exacta entra sin sesion', () => {
    expect(isMachineApi('/api/memory/auto')).toBe(true);
    expect(isMachineApi('/api/memory/build')).toBe(false);
    expect(isMachineApi('/api/memory/auto/x')).toBe(false);
  });
});
