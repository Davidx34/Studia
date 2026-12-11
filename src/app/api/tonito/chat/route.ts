import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { createAdminSupabase, hasServiceRoleKey } from '@/lib/supabase/admin';
import { QUOTA_POLICIES, consumeQuota, quotaDeniedBody } from '@/lib/security/rateLimit';
import { preguntarGroq, type Turno } from '@/lib/soi/asistente';
import type { Resumen } from '@/lib/academico/estudiante';
import type { ComunicadoEstudiante } from '@/lib/academico/permisos';
import { conNombre, fichaEstudiante, limpiar, MENSAJE_ADULTO, misTemas, necesitaAdulto, personasMias, SISTEMA_TONITO, tipoDeRiesgo, type Intento } from '@/lib/tonito/asistente';

// Chat de Toñito con los datos del propio estudiante. Todo se LEE con su sesion (los mismos permisos que en pantalla). Solo Groq.
export const maxDuration = 30;

const MAX = 500;
const error = (mensaje: string, status: number) => NextResponse.json({ error: mensaje }, { status });
// Mismo formato de eventos que esperaba el widget (antes llegaba por partes desde una Edge Function).
const eventos = (texto: string) => new Response(`data: ${JSON.stringify({ chunk: texto })}\n\ndata: {"done":true}\n\n`, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } });

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const mensaje = typeof body?.message === 'string' ? body.message.trim().slice(0, MAX) : '';
    if (!mensaje) return error('Escribe una pregunta.', 400);
    const moduleId = typeof body?.moduleId === 'string' && /^[0-9a-f-]{36}$/i.test(body.moduleId) ? body.moduleId : null;

    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return error('Inicia sesión de nuevo.', 401);
    // Las funciones escolar_* y algunas tablas no estan en los tipos generados de Supabase.
    const db = supabase as any;

    const { data: perfil } = await db.from('profiles').select('full_name, username, role').eq('id', user.id).single();
    if (perfil?.role !== 'student') return error('Toñito es para estudiantes.', 403);
    const nombre = String(perfil.full_name || perfil.username || '').split(' ')[0] || 'campeón';

    const guardar = (role: 'user' | 'tonito', message: string) => db.from('tonito_conversations').insert({ user_id: user.id, module_id: moduleId, role, message, interaction_type: 'chat' });

    // Antes que nada: lo que pide un adulto no se manda a la IA ni se frena por cupo.
    const riesgo = tipoDeRiesgo(mensaje);
    if (riesgo) {
      const respuesta = conNombre(MENSAJE_ADULTO, nombre);
      await guardar('user', mensaje);
      await guardar('tonito', respuesta);
      // Aviso a orientacion (una remision en Psicorientacion). Si falla, el estudiante igual recibe su mensaje.
      try {
        if (hasServiceRoleKey()) await (createAdminSupabase() as any).rpc('escolar_aviso_riesgo', { p_usuario: user.id, p_categoria: riesgo });
      } catch (e) {
        console.error('[TONITO_AVISO_RIESGO]', (e as Error).message.slice(0, 200));
      }
      return eventos(respuesta);
    }

    const llave = process.env.GROQ_API_KEY?.trim();
    if (!llave) return error('El asistente aún no está configurado.', 503);

    const admin = hasServiceRoleKey() ? createAdminSupabase() : null;
    const cupo = await consumeQuota((fn, args) => (admin ? (admin as any).rpc(fn, args) : Promise.resolve({ data: null, error: { message: 'sin llave' } })), user.id, QUOTA_POLICIES.tonitoChat);
    if (!cupo.allowed) return NextResponse.json(quotaDeniedBody(cupo.retryAfterSeconds, 'preguntas a Toñito'), { status: 429, headers: { 'Retry-After': String(cupo.retryAfterSeconds) } });

    // Si una lectura del colegio falla, Toñito responde con lo que haya.
    const rpc = async <T,>(n: string, vacio: T): Promise<T> => {
      const r = await db.rpc(n);
      return r.error ? vacio : ((r.data as T) ?? vacio);
    };
    const [intentos, escuela, comunicados, modulo] = await Promise.all([
      db.from('question_attempts').select('question_id, module_id, concept_tag, was_correct, attempted_at').eq('student_id', user.id).order('attempted_at', { ascending: false }).limit(1000),
      rpc<Resumen | null>('escolar_mi_resumen', null),
      rpc<ComunicadoEstudiante[]>('escolar_mis_comunicados', []),
      moduleId ? db.from('content_modules').select('title').eq('id', moduleId).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const filas: Intento[] = intentos.data ?? [];
    const etiquetas = Array.from(new Set(filas.map((f) => f.concept_tag).filter(Boolean)));
    const conceptos = etiquetas.length ? await db.from('classroom_concepts').select('tag, label').in('tag', etiquetas.slice(0, 100)) : { data: [] };
    const modulos = filas.length ? await db.from('content_modules').select('id, title').in('id', Array.from(new Set(filas.map((f) => f.module_id))).slice(0, 100)) : { data: [] };
    const nombres = new Map<string, string>([
      ...(modulos.data ?? []).map((m: any) => [m.id, m.title] as [string, string]),
      ...(conceptos.data ?? []).map((c: any) => [c.tag, c.label] as [string, string]),
    ]);

    const hoy = new Date(Date.now() - 5 * 3_600_000); // hora de Colombia
    const dias = new Set(filas.filter((f) => Date.now() - Date.parse(f.attempted_at) < 14 * 86_400_000).map((f) => f.attempted_at.slice(0, 10))).size;
    const personas = personasMias(String(perfil.full_name || ''), escuela);
    const ficha = fichaEstudiante({ temas: misTemas(filas, nombres), dias, modulo: modulo.data?.title ?? null, escuela, comunicados, hoy }, personas);

    const turnos: Turno[] = [
      ...(Array.isArray(body?.history) ? body.history : [])
        .filter((h: any) => (h?.role === 'user' || h?.role === 'tonito') && typeof h.text === 'string' && h.text.trim() && !necesitaAdulto(h.text))
        .slice(-4)
        .map((h: any) => ({ rol: h.role === 'user' ? 'usuario' : 'asistente', texto: limpiar(h.text.slice(0, 800), personas) }) as Turno),
      { rol: 'usuario', texto: limpiar(mensaje, personas) },
    ];

    const cruda = await preguntarGroq(ficha, turnos, llave, fetch, SISTEMA_TONITO);
    if (!cruda) return error('Toñito no puede responder ahora.', 502);
    const respuesta = conNombre(cruda, nombre);
    await guardar('user', mensaje);
    await guardar('tonito', respuesta);
    return eventos(respuesta);
  } catch (e) {
    console.error('[TONITO_CHAT]', (e as Error).message.slice(0, 200));
    return error('Toñito no puede responder ahora.', 500);
  }
}
