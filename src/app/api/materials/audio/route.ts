import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { createAdminSupabase, hasServiceRoleKey, MISSING_SERVICE_KEY_MESSAGE } from '@/lib/supabase/admin';
import { QUOTA_POLICIES, consumeQuota, quotaDeniedBody } from '@/lib/security/rateLimit';
import { AUDIO_BUCKET, audioPath, isAiVoice } from '@/lib/audiobook/aiVoices';
import { toBlocks } from '@/lib/audiobook/blocks';
import { generateMissing, type ExistingPart } from '@/lib/audiobook/generate';
import { pcmToMp3, secondsOf } from '@/lib/audiobook/mp3';
import { synthesize } from '@/lib/audiobook/tts';

// Genera el audio de UN material con UNA voz, por tandas. SOLO el profesor dueño. El navegador llama hasta que done = total.
export const maxDuration = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const materialId = typeof body?.materialId === 'string' ? body.materialId : '';
    const voice = body?.voice;
    if (!UUID_RE.test(materialId) || !isAiVoice(voice)) return fail(400, 'Petición inválida.');

    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return fail(401, 'No autenticado');

    // Un material ajeno responde igual que uno que no existe.
    const { data: material } = await supabase.from('teaching_materials').select('id, classroom_id, processing_status').eq('id', materialId).eq('teacher_id', user.id).maybeSingle();
    if (!material) return fail(404, 'Material no encontrado');
    if (material.processing_status !== 'completed') return fail(409, 'El material aún no está procesado.');
    if (!process.env.GEMINI_API_KEY) return fail(503, 'No hay un proveedor de voz configurado.');
    if (!hasServiceRoleKey()) return fail(503, MISSING_SERVICE_KEY_MESSAGE);

    const admin: any = createAdminSupabase();
    const { data: existing, error } = await admin.from('material_audio').select('block_index, total_blocks, text_hash, storage_path').eq('material_id', materialId).eq('voice', voice);
    if (error) return fail(503, 'Falta preparar la base de datos para el audio (migración 105).');

    const { data: chunks, error: chunkError } = await supabase.from('material_chunks').select('content').eq('material_id', materialId).order('chunk_index');
    if (chunkError) return fail(500, 'No pudimos leer el material.');
    const blocks = toBlocks((chunks ?? []) as { content: string }[]);
    if (blocks.length === 0) return fail(422, 'Este material no tiene texto para leer.');

    const quota = await consumeQuota((fn, args) => admin.rpc(fn, args), user.id, QUOTA_POLICIES.audioGenerate);
    if (!quota.allowed) return NextResponse.json(quotaDeniedBody(quota.retryAfterSeconds, 'audio'), { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } });

    const oldPaths = new Map<number, string>((existing ?? []).map((r: any) => [r.block_index, r.storage_path]));
    const result = await generateMissing(blocks, (existing ?? []) as ExistingPart[], {
      synthesize: async (text) => {
        const r = await synthesize(text, voice);
        if (!r.ok) {
          console.warn('[materials/audio]', r.reason, r.detail);
          return { ok: false, reason: r.reason };
        }
        return { ok: true, mp3: pcmToMp3(r.pcm), seconds: secondsOf(r.pcm) };
      },
      save: async (index, block, total, audio) => {
        const path = audioPath(material.classroom_id, materialId, voice, index, block.hash);
        const up = await admin.storage.from(AUDIO_BUCKET).upload(path, audio.mp3, { contentType: 'audio/mpeg', upsert: true });
        if (up.error) return false;
        const row = { material_id: materialId, classroom_id: material.classroom_id, voice, block_index: index, total_blocks: total, title: block.title, content: block.content, text_hash: block.hash, storage_path: path, seconds: audio.seconds, bytes: audio.mp3.length };
        const saved = await admin.from('material_audio').upsert(row, { onConflict: 'material_id,voice,block_index' });
        if (saved.error) return false;
        const old = oldPaths.get(index);
        if (old && old !== path) await admin.storage.from(AUDIO_BUCKET).remove([old]);
        return true;
      },
    });

    // Si el material cambio y ahora tiene menos partes, sobran las ultimas.
    const extra = (existing ?? []).filter((r: any) => r.block_index >= blocks.length);
    if (extra.length > 0) {
      await admin.storage.from(AUDIO_BUCKET).remove(extra.map((r: any) => r.storage_path));
      await admin.from('material_audio').delete().eq('material_id', materialId).eq('voice', voice).gte('block_index', blocks.length);
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error('[materials/audio] error:', e instanceof Error ? e.message : e);
    return fail(500, 'Error inesperado.');
  }
}
