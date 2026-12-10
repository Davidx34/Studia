import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { createAdminSupabase, hasServiceRoleKey } from '@/lib/supabase/admin';
import { QUOTA_POLICIES, consumeQuota, quotaDeniedBody } from '@/lib/security/rateLimit';
import { aplanar, type Nota } from '@/lib/academico/reporteGrafico';
import { nombreGrupo } from '@/lib/academico/notas';
import type { Consolidado } from '@/lib/academico/consolidado';
import type { Contexto } from '@/lib/academico/datos';
import type { FilaResumen } from '@/lib/academico/reportes';
import { armarFicha, mostrarNombres, ocultarNombres, personasDe, preguntarGroq, type Turno } from '@/lib/soi/asistente';

// Asistente del docente. Los datos se leen con la sesion de quien pregunta (mismos permisos que en pantalla) y solo se lee: no cambia nada.
export const maxDuration = 30;

const MAX = 500;
const error = (mensaje: string, status: number) => NextResponse.json({ error: mensaje }, { status });

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const turnos: Turno[] = (Array.isArray(body?.turnos) ? body.turnos : [])
      .filter((t: Turno) => (t?.rol === 'usuario' || t?.rol === 'asistente') && typeof t.texto === 'string' && t.texto.trim())
      .slice(-5)
      .map((t: Turno) => ({ rol: t.rol, texto: t.texto.slice(0, t.rol === 'usuario' ? MAX : 1500) }));
    if (turnos[turnos.length - 1]?.rol !== 'usuario') return error('Escribe una pregunta.', 400);

    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return error('Inicia sesión de nuevo.', 401);

    // Las funciones escolar_* no estan en los tipos generados de Supabase.
    const db = supabase as unknown as { rpc: (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> };
    const leer = async <T>(nombre: string, args?: Record<string, unknown>): Promise<T> => {
      const r = await db.rpc(nombre, args);
      if (r.error) throw new Error(`${nombre}: ${r.error.message}`);
      return r.data as T;
    };

    const institucion = (await leer<Contexto>('escolar_contexto')).instituciones[0];
    const roles = institucion?.roles ?? [];
    if (!institucion || !roles.includes('docente') || roles.some((r) => r === 'rector' || r === 'coordinador' || r === 'secretaria')) return error('El asistente por ahora es solo para docentes.', 403);

    const llave = process.env.GROQ_API_KEY?.trim();
    if (!llave) return error('El asistente aún no está configurado.', 503);

    const admin = hasServiceRoleKey() ? createAdminSupabase() : null;
    const cupo = await consumeQuota((fn, args) => (admin ? (admin as any).rpc(fn, args) : Promise.resolve({ data: null, error: { message: 'sin llave' } })), user.id, QUOTA_POLICIES.soiAsistente);
    if (!cupo.allowed) return NextResponse.json(quotaDeniedBody(cupo.retryAfterSeconds, 'respuestas al asistente'), { status: 429, headers: { 'Retry-After': String(cupo.retryAfterSeconds) } });

    const periodos = institucion.periodos;
    const elegido = periodos.findIndex((p) => p.id === body?.periodo);
    const abierto = periodos.findIndex((p) => !p.cerrado);
    const i = elegido >= 0 ? elegido : abierto >= 0 ? abierto : periodos.length - 1;
    const periodo = periodos[i];
    if (!periodo) return error('El colegio aún no tiene periodos.', 409);

    const notasDe = async (id: string) => aplanar((await leer<Consolidado>('escolar_reporte_notas', { p_institucion: institucion.id, p_periodo: id })).estudiantes);
    const [filas, todas, previas] = await Promise.all([
      leer<FilaResumen[]>('escolar_resumen', { p_institucion: institucion.id, p_periodo: periodo.id }),
      notasDe(periodo.id),
      periodos[i - 1] ? notasDe(periodos[i - 1].id).catch(() => [] as Nota[]) : Promise.resolve([] as Nota[]),
    ]);
    const dictadas = new Set(filas.map((f) => `${nombreGrupo(f.grado, f.letra)}|${f.asignatura}`));
    const mias = (lista: Nota[]) => lista.filter((x) => dictadas.has(`${x.curso}|${x.asignatura}`));
    const notas = mias(todas);
    const antes = mias(previas);
    const personas = personasDe([...antes, ...notas]);

    const mencionados = new Set<string>();
    const ocultos = turnos.map((t) => {
      const o = ocultarNombres(t.texto, personas);
      o.mencionados.forEach((c) => mencionados.add(c));
      return { rol: t.rol, texto: o.texto };
    });
    const ficha = armarFicha({ periodo: periodo.nombre, cerrado: periodo.cerrado, corte: institucion.nota_aprobacion, maximo: institucion.escala_max, filas, notas, antes, personas, mencionados: Array.from(mencionados) });

    const respuesta = await preguntarGroq(ficha, ocultos, llave);
    if (!respuesta) return error('El asistente no pudo responder. Inténtalo en un momento.', 502);
    return NextResponse.json({ respuesta: mostrarNombres(respuesta, personas) });
  } catch (e) {
    console.error('[SOI_ASISTENTE]', (e as Error).message.slice(0, 200));
    return error('El asistente no pudo responder. Inténtalo en un momento.', 500);
  }
}
