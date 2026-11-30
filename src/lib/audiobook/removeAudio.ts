// Borra el audio de un material (al eliminarlo o volver a procesarlo). Con la llave de servicio, SOLO despues de comprobar que el material es de quien lo pide. Nunca lanza.
import { createAdminSupabase, hasServiceRoleKey } from '@/lib/supabase/admin';
import { AUDIO_BUCKET } from './aiVoices';

export async function removeMaterialAudio(materialId: string): Promise<void> {
  if (!hasServiceRoleKey()) return;
  try {
    const admin: any = createAdminSupabase();
    const { data, error } = await admin.from('material_audio').select('storage_path').eq('material_id', materialId);
    if (error || !data?.length) return; // sin la migracion 105 no hay nada que borrar
    await admin.storage.from(AUDIO_BUCKET).remove(data.map((r: { storage_path: string }) => r.storage_path));
    await admin.from('material_audio').delete().eq('material_id', materialId);
  } catch (e) {
    console.warn('[material-audio] no se pudo borrar:', e instanceof Error ? e.message : e);
  }
}
