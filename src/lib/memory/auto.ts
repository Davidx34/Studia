// Memoria automatica (migracion 132): toma de la cola UNA clase vencida, la construye y la saca de la cola. Una interaccion nueva mientras tanto cambia due_at, y por eso cada escritura
// final exige el due_at que se reclamo: asi no se pierde el trabajo pendiente.
import type { ModelCaller } from './extract';
import { claimMemory, runMemoryBuild } from './build';
import { contributeToGlobal } from './global';

export const MAX_ATTEMPTS = 5;
const LEASE_MS = 15 * 60_000;
const RETRY_MS = 5 * 60_000;

export interface QueueItem {
  classroomId: string;
  lease: string;
}

export async function takeDueClass(admin: any, now: number = Date.now()): Promise<QueueItem | null> {
  const { data } = await admin.from('class_memory_queue').select('classroom_id, due_at, attempts').lte('due_at', new Date(now).toISOString()).lt('attempts', MAX_ATTEMPTS).order('due_at').limit(1);
  const row = data?.[0];
  if (!row) return null;
  const { data: taken } = await admin
    .from('class_memory_queue')
    .update({ due_at: new Date(now + LEASE_MS).toISOString(), attempts: row.attempts + 1 })
    .eq('classroom_id', row.classroom_id)
    .eq('due_at', row.due_at)
    .select('due_at');
  return taken?.[0] ? { classroomId: row.classroom_id, lease: taken[0].due_at } : null;
}

export async function buildQueuedClass(admin: any, item: QueueItem, call: ModelCaller, now: () => number = Date.now): Promise<'done' | 'retry'> {
  let done = false;
  const claim = await claimMemory(admin, item.classroomId, false, now());
  if (claim.state === 'claimed') {
    await runMemoryBuild(admin, item.classroomId, call, { now });
    const { data } = await admin.from('class_memory').select('status, stats').eq('classroom_id', item.classroomId).maybeSingle();
    done = data?.status === 'ready' && !data.stats?.incomplete;
    await contributeToGlobal(admin, item.classroomId);
  }
  const queue = admin.from('class_memory_queue');
  const write = done ? queue.delete() : queue.update({ due_at: new Date(now() + RETRY_MS).toISOString() });
  await write.eq('classroom_id', item.classroomId).eq('due_at', item.lease);
  return done ? 'done' : 'retry';
}
