// Las evaluaciones que todavia no tienen preguntas aprobadas, para AVISAR al profesor. Es solo un aviso: si no se puede leer, no se avisa y nada falla.

import { supabaseBankDb } from './examBankDb';
import { unreadyExamNames } from './examReady';
import { parseBlueprint } from './parse';

export async function loadUnreadyExamNames(db: any, classroomId: string, status: 'draft' | 'published'): Promise<string[]> {
  try {
    const { data } = await db.from('course_blueprints').select('id, doc').eq('classroom_id', classroomId).eq('status', status).limit(1);
    const parsed = data?.[0] ? parseBlueprint(data[0].doc) : null;
    return parsed?.ok ? unreadyExamNames(parsed.blueprint, await supabaseBankDb(db).listQuestions(data[0].id)) : [];
  } catch {
    return [];
  }
}
