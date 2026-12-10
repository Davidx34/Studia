import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { createAdminSupabase, hasServiceRoleKey } from '@/lib/supabase/admin';
import { QUOTA_POLICIES, consumeQuota, quotaDeniedBody } from '@/lib/security/rateLimit';
import { aplanar, type Nota } from '@/lib/academico/reporteGrafico';
import { nombreGrupo } from '@/lib/academico/notas';
import type { Consolidado } from '@/lib/academico/consolidado';
import type { Contexto } from '@/lib/academico/datos';
import type { FilaResumen } from '@/lib/academico/reportes';
import { armarFicha, mostrarNombres, ocultarNombres, personasDe, preguntarGroq, SISTEMA, type Persona, type Turno } from '@/lib/soi/asistente';
import { docentesDe, fichaDireccion, SISTEMA_DIRECCION } from '@/lib/soi/direccion';
import type { Seguimiento } from '@/lib/academico/coordinacion';
import type { Tablero } from '@/lib/academico/tablero';

// Asistente del SOI: docente (sus cursos) o rectoria y coordinacion (su alcance). Los datos se leen con la sesion de quien pregunta (mismos permisos que en pantalla) y solo se lee: no cambia nada.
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
    const direccion = roles.includes('rector') || roles.includes('coordinador');
    if (!institucion || (!direccion && (!roles.includes('docente') || roles.includes('secretaria')))) return error('El asistente aún no está disponible para tu cargo.', 403);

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
    const previasDe = () => (periodos[i - 1] ? notasDe(periodos[i - 1].id).catch(() => [] as Nota[]) : Promise.resolve([] as Nota[]));
    const comun = { periodo: periodo.nombre, cerrado: periodo.cerrado, corte: institucion.nota_aprobacion, maximo: institucion.escala_max };
    const args = { p_institucion: institucion.id, p_periodo: periodo.id };

    let personas: Persona[];
    let ficha: (mencionados: string[]) => string;
    if (direccion) {
      const [notas, antes, seguimiento, tablero] = await Promise.all([
        notasDe(periodo.id),
        previasDe(),
        leer<Seguimiento>('escolar_coordinacion', args),
        // El tablero general no lo ve la coordinacion de area.
        leer<Tablero>('escolar_tablero', args).catch(() => null),
      ]);
      const estudiantes = personasDe([...antes, ...notas]);
      const docentes = docentesDe(seguimiento.cursos);
      personas = [...docentes, ...estudiantes];
      ficha = (mencionados) => fichaDireccion({ ...comun, areas: seguimiento.alcance, notas, antes, cursos: seguimiento.cursos, tablero, estudiantes, docentes, mencionados, hoy: new Date() });
    } else {
      const [filas, todas, previas] = await Promise.all([leer<FilaResumen[]>('escolar_resumen', args), notasDe(periodo.id), previasDe()]);
      const dictadas = new Set(filas.map((f) => `${nombreGrupo(f.grado, f.letra)}|${f.asignatura}`));
      const mias = (lista: Nota[]) => lista.filter((x) => dictadas.has(`${x.curso}|${x.asignatura}`));
      const notas = mias(todas);
      const antes = mias(previas);
      const estudiantes = personasDe([...antes, ...notas]);
      personas = estudiantes;
      ficha = (mencionados) => armarFicha({ ...comun, filas, notas, antes, personas: estudiantes, mencionados });
    }

    const mencionados = new Set<string>();
    const ocultos = turnos.map((t) => {
      const o = ocultarNombres(t.texto, personas);
      o.mencionados.forEach((c) => mencionados.add(c));
      return { rol: t.rol, texto: o.texto };
    });

    const respuesta = await preguntarGroq(ficha(Array.from(mencionados)), ocultos, llave, fetch, direccion ? SISTEMA_DIRECCION : SISTEMA);
    if (!respuesta) return error('El asistente no pudo responder. Inténtalo en un momento.', 502);
    return NextResponse.json({ respuesta: mostrarNombres(respuesta, personas) });
  } catch (e) {
    console.error('[SOI_ASISTENTE]', (e as Error).message.slice(0, 200));
    return error('El asistente no pudo responder. Inténtalo en un momento.', 500);
  }
}
