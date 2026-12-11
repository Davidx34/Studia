// Lectura del proceso de aprendizaje (migracion 140): de las respuestas de practica a perfiles, cruces con la nota y acciones.
// Son reglas fijas y explicables; cada conclusion lleva la cifra que la respalda.
import { createClient } from '@/lib/supabase/client';

/** [preguntas, acertadas al primer intento, acertadas en el ultimo, falladas varias veces y aun mal]. */
export type Tema = [number, number, number, number];

export interface DatosProceso {
  temas: Record<string, { nombre: string; modulo: string | null }>;
  estudiantes: { id: string; nombre: string; vinculado: boolean; temas: Record<string, Tema>; semanas: Record<string, [number, number]>; ultima: string | null }[];
  preguntas: { tema: string; texto: string; respondieron: number; fallaron: number; siguen: number; error: string | null }[];
}

export const SEMANAS = 8;
/** Con menos preguntas no se juzga: un tema, y el estudiante en conjunto. */
export const MINIMO_TEMA = 3;
export const MINIMO_TOTAL = 5;
export const DOMINA = 80;

export type Cruce = 'coincide' | 'nota_sin_dominio' | 'dominio_sin_nota' | 'ambos_bajos' | 'sin_evidencia';
export const NOMBRE_CRUCE: Record<Cruce, string> = {
  coincide: 'Nota y dominio van bien',
  nota_sin_dominio: 'La nota va por encima de lo que domina',
  dominio_sin_nota: 'Domina más de lo que dice la nota',
  ambos_bajos: 'Nota y dominio bajos',
  sin_evidencia: 'Sin práctica suficiente',
};

export type Perfil = 'solido' | 'persevera' | 'avanza' | 'se_atasca' | 'poco_constante' | 'sin_evidencia';
export const PERFILES: Record<Perfil, { nombre: string; lectura: string }> = {
  solido: { nombre: 'Sólido', lectura: 'Acierta desde el principio y lo mantiene.' },
  persevera: { nombre: 'Aprende de sus errores', lectura: 'Empieza fallando y termina acertando.' },
  avanza: { nombre: 'En camino', lectura: 'Avanza, pero todavía hay temas sin asegurar.' },
  se_atasca: { nombre: 'Se atasca', lectura: 'Repite preguntas y las sigue fallando: necesita otra explicación.' },
  poco_constante: { nombre: 'Practica poco', lectura: 'Casi no ha practicado en las últimas semanas.' },
  sin_evidencia: { nombre: 'Sin datos', lectura: 'Todavía no hay respuestas suficientes.' },
};

export interface Lectura {
  id: string;
  nombre: string;
  vinculado: boolean;
  preguntas: number;
  inicial: number | null;
  dominio: number | null;
  mejora: number | null;
  repetidos: number;
  dias: number;
  /** De la mas antigua a la actual. */
  actividad: number[];
  porTema: Record<string, number | null>;
  nota: number | null;
  cruce: Cruce;
  perfil: Perfil;
}

const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : null);

export function leerEstudiante(e: DatosProceso['estudiantes'][number], nota: number | null, corte: number): Lectura {
  const filas = Object.values(e.temas);
  const suma = (i: 0 | 1 | 2 | 3) => filas.reduce((s, t) => s + t[i], 0);
  const preguntas = suma(0);
  const hay = preguntas >= MINIMO_TOTAL;
  const inicial = hay ? pct(suma(1), preguntas) : null;
  const dominio = hay ? pct(suma(2), preguntas) : null;
  const mejora = inicial !== null && dominio !== null ? dominio - inicial : null;
  const repetidos = suma(3);
  const actividad = Array.from({ length: SEMANAS }, (_, i) => e.semanas[String(SEMANAS - 1 - i)]?.[0] ?? 0);
  const dias = Object.entries(e.semanas).reduce((s, [semana, v]) => s + (Number(semana) < SEMANAS ? v[1] : 0), 0);
  const cruce: Cruce =
    dominio === null || nota === null
      ? 'sin_evidencia'
      : nota >= corte && (dominio < corte || nota - dominio >= 25)
        ? 'nota_sin_dominio'
        : dominio >= corte && (nota < corte || dominio - nota >= 25)
          ? 'dominio_sin_nota'
          : nota < corte && dominio < corte
            ? 'ambos_bajos'
            : 'coincide';
  const perfil: Perfil =
    dominio === null
      ? 'sin_evidencia'
      : repetidos / preguntas >= 0.15 && dominio < DOMINA
        ? 'se_atasca'
        : dias < 3
          ? 'poco_constante'
          : (mejora as number) >= 15
            ? 'persevera'
            : dominio >= DOMINA
              ? 'solido'
              : 'avanza';
  const porTema = Object.fromEntries(Object.entries(e.temas).map(([k, t]) => [k, t[0] >= MINIMO_TEMA ? pct(t[2], t[0]) : null]));
  return { id: e.id, nombre: e.nombre, vinculado: e.vinculado, preguntas, inicial, dominio, mejora, repetidos, dias, actividad, porTema, nota, cruce, perfil };
}

export interface ResumenTema {
  tema: string;
  nombre: string;
  modulo: string | null;
  inicial: number;
  dominio: number;
  conEvidencia: number;
  porReforzar: string[];
}

/** Los temas del curso, del mas flojo al mas firme. */
export function resumirTemas(d: DatosProceso, corte: number): ResumenTema[] {
  const claves = Array.from(new Set(d.estudiantes.flatMap((e) => Object.keys(e.temas))));
  return claves
    .flatMap((tema) => {
      const con = d.estudiantes.filter((e) => (e.temas[tema]?.[0] ?? 0) >= MINIMO_TEMA);
      if (!con.length) return [];
      const suma = (i: 0 | 1 | 2) => con.reduce((s, e) => s + e.temas[tema][i], 0);
      return [{
        tema,
        nombre: d.temas[tema]?.nombre ?? tema.replace(/_/g, ' '),
        modulo: d.temas[tema]?.modulo ?? null,
        inicial: pct(suma(1), suma(0)) as number,
        dominio: pct(suma(2), suma(0)) as number,
        conEvidencia: con.length,
        porReforzar: con.filter((e) => (pct(e.temas[tema][2], e.temas[tema][0]) as number) < corte).map((e) => e.nombre),
      }];
    })
    .sort((a, b) => a.dominio - b.dominio);
}

export interface Accion {
  titulo: string;
  evidencia: string;
  hacer: string;
  quienes: string[];
}

/** Que hacer esta semana, en orden de urgencia. */
export function acciones(lecturas: readonly Lectura[], temas: readonly ResumenTema[], preguntas: DatosProceso['preguntas'], corte: number): Accion[] {
  const r: Accion[] = [];
  const de = (f: (l: Lectura) => boolean) => lecturas.filter(f).map((l) => l.nombre);
  const flojo = temas.find((t) => t.porReforzar.length >= Math.max(2, t.conEvidencia * 0.3));
  if (flojo) {
    const medioCurso = flojo.porReforzar.length >= flojo.conEvidencia / 2;
    r.push({
      titulo: `Reforzar «${flojo.nombre}»`,
      evidencia: `${flojo.porReforzar.length} de ${flojo.conEvidencia} aún no llegan a ${corte} % en este tema.`,
      hacer: medioCurso ? 'Vuelve a explicarlo a todo el curso con un ejemplo distinto al de la primera vez.' : 'Trabaja este tema en un grupo pequeño mientras el resto avanza.',
      quienes: flojo.porReforzar,
    });
  }
  const p = preguntas[0];
  if (p && p.fallaron / p.respondieron >= 0.4) {
    r.push({
      titulo: 'Aclarar una confusión concreta',
      evidencia: `${p.fallaron} de ${p.respondieron} fallaron al primer intento «${p.texto}»${p.error ? `; lo que más respondieron mal: «${p.error}»` : ''}.`,
      hacer: 'Pide que expliquen por qué esa respuesta parece correcta antes de corregirla.',
      quienes: [],
    });
  }
  const atascados = de((l) => l.perfil === 'se_atasca');
  if (atascados.length) r.push({ titulo: 'Acompañar a quienes se atascan', evidencia: 'Repiten preguntas y las siguen fallando.', hacer: 'Revisa con cada uno una pregunta fallada y pídele que piense en voz alta.', quienes: atascados });
  const inflados = de((l) => l.cruce === 'nota_sin_dominio');
  if (inflados.length) r.push({ titulo: 'Verificar lo que dice la nota', evidencia: 'Aprueban en la planilla, pero en la práctica no lo demuestran.', hacer: 'Haz una comprobación corta y oral antes de pasar al siguiente tema.', quienes: inflados });
  const ocultos = de((l) => l.cruce === 'dominio_sin_nota');
  if (ocultos.length) r.push({ titulo: 'Revisar qué está midiendo la nota', evidencia: 'Dominan en la práctica más de lo que refleja la planilla.', hacer: 'Mira entregas, asistencia y tiempos: puede haber algo distinto al conocimiento frenando la nota.', quienes: ocultos });
  const poco = de((l) => l.vinculado && (l.perfil === 'poco_constante' || l.perfil === 'sin_evidencia'));
  if (poco.length) r.push({ titulo: 'Recuperar la práctica', evidencia: `${poco.length} con cuenta casi no han practicado.`, hacer: 'Acuerda una meta corta (dos días de práctica esta semana) y revisa el viernes.', quienes: poco });
  const mejoran = de((l) => l.perfil === 'persevera');
  if (mejoran.length) r.push({ titulo: 'Reconocer el esfuerzo', evidencia: 'Empezaron fallando y terminaron acertando.', hacer: 'Díselo a cada uno y, si quieren, que cuenten qué les sirvió.', quienes: mejoran });
  return r;
}

/** Preguntas para pensar la ensenanza, sacadas de los datos del curso. */
export function reflexiones(lecturas: readonly Lectura[], temas: readonly ResumenTema[]): string[] {
  const r: string[] = [];
  const subio = [...temas].sort((a, b) => b.dominio - b.inicial - (a.dominio - a.inicial))[0];
  if (subio && subio.dominio - subio.inicial >= 15) r.push(`«${subio.nombre}» pasó de ${subio.inicial} % a ${subio.dominio} % con la práctica. ¿Qué lo destrabó y puede servir en otro tema?`);
  const quieto = temas.find((t) => t.dominio < 70 && t.dominio - t.inicial < 8);
  if (quieto) r.push(`En «${quieto.nombre}» practicar casi no cambia el resultado (${quieto.inicial} % a ${quieto.dominio} %). ¿Falta una explicación, un ejemplo o un saber anterior?`);
  const firme = temas.length > 1 ? temas[temas.length - 1] : null;
  if (firme && firme.inicial >= 85) r.push(`«${firme.nombre}» ya salía bien al primer intento (${firme.inicial} %). ¿Conviene dedicarle menos tiempo o subir el reto?`);
  const sinDatos = lecturas.filter((l) => l.dominio === null).length;
  if (sinDatos > lecturas.length / 3) r.push(`${sinDatos} de ${lecturas.length} no tienen práctica suficiente. ¿Les falta cuenta, tiempo, conexión o motivo para entrar?`);
  return r;
}

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export async function cargarProceso(asignacion: string): Promise<DatosProceso> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc('escolar_proceso_aprendizaje', { p_asignacion: asignacion });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as DatosProceso;
}
