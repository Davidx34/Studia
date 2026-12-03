// Piezas compartidas de generacion de preguntas con Cohere, usadas por
// /api/generate-questions (flujo automatico existente) y por
// /api/regenerate-module-questions (Mejora Estructural 2: pool
// configurable por el profesor). Extraido para no duplicar el prompt de
// formato JSON por tipo ni la normalizacion de minijuegos en dos lugares.

import { generateEmbedding } from '@/lib/embeddings/generate';
import { retrieveContext } from '@/lib/rag/retrieve';
import { routeText, describeAttempts, hasProviderFor, chainFor, chainWithCohere, type Candidate } from '@/lib/ai/gateway';
import { protectLatexBackslashes, escapeInvalidJsonBackslashes } from '@/lib/json/latexJson';

export const RAG_MATCH_COUNT = 5;

// Fase 1.1 (post-auditoria): limite de caracteres del contexto que se
// inyecta en el prompt de generacion. Antes eran 1500 caracteres
// hardcodeados en 3 sitios distintos (generate-questions x2,
// regeneratePool x1) y desincronizados entre si -- quedaba truncado a
// menudo el primer parrafo del material, cortando derivaciones largas
// (ej. maximizacion de utilidad con Lagrange). Un solo punto de verdad:
// quien necesite truncar el contexto RAG debe importar esta constante,
// nunca hardcodear el numero.
//
// Review 360 (2026-09-13): subido de 5500 a 16000. Con 5500 y el tamaño
// real de chunk medido en produccion (avg 1821 chars, 456 tokens -- el
// chunker esta bien calibrado contra CHUNK_TARGET_TOKENS=500), solo
// entraban 3 chunks: el 4to acumulaba >5500 y joinChunksWithinLimit
// cortaba. Es decir, de los RAG_MATCH_COUNT=5 chunks recuperados se
// descartaba el 40% SIEMPRE, de forma deterministica -- se pagaba el
// embedding y la busqueda para tirar dos resultados. 16000 chars son
// ~4000 tokens: holgado para Aya 32B (contexto de 8k+) incluso sumando
// el resto del prompt (instrucciones por tipo + taxonomia + reglas de
// minijuego rondan los 3000 chars), y deja entrar los 5 chunks completos
// con margen.
export const RAG_CONTEXT_CHAR_LIMIT = 16000;

// Une chunks de material respetando RAG_CONTEXT_CHAR_LIMIT a nivel de CHUNK
// COMPLETO -- nunca corta un chunk a la mitad. Antes cada llamador (aqui
// mismo, x3 sitios) truncaba el contexto YA concatenado con un substring()
// crudo en generate-questions/route.ts y regeneratePool.ts, lo que si podia
// partir cualquier chunk individual a la mitad cuando el contexto total
// superaba el limite -- con RAG_MATCH_COUNT=5 chunks de ~2000 chars cada
// uno (500 tokens / 0.25 tokens-por-char), 5 chunks suman ~10000 chars,
// bien por encima del limite de 5500: esto pasaba en la practica, no era
// un caso de borde. Cortar a la mitad es especialmente grave ahora que
// markdownChunking.ts protege tablas/bloques de codigo dentro de CADA
// chunk -- un truncamiento ciego aguas abajo podia volver a partirlos, o
// cortar el prefijo "[Sección: ...]" a mitad de camino. Es preferible un
// contexto un poco mas corto (menos chunks) a uno mas largo con el ultimo
// chunk cortado a medias.
export function joinChunksWithinLimit(chunks: string[], limit: number): string {
  let result = '';
  for (const c of chunks) {
    if (result.length === 0) {
      // Primer chunk: si el solo ya excede el limite, se trunca (mismo
      // comportamiento defensivo que el substring() anterior -- mejor
      // contexto truncado que ninguno); si no, se incluye completo.
      result = c.length > limit ? c.slice(0, limit) : c;
      continue;
    }
    const candidate = `${result}\n\n${c}`;
    if (candidate.length > limit) break;
    result = candidate;
  }
  return result;
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Busca el contexto mas relevante para el modulo. Primero la recuperacion HIBRIDA (vectores + texto completo en español,
// varias consultas fusionadas; ver src/lib/rag/retrieve.ts). Si no esta disponible (funcion de la base ausente, sin
// resultados), el camino de siempre: embedding + match_material_chunks con respaldo a los primeros chunks.
// Criterio del profesor (2026-11-11): las preguntas deben salir EXPLICITAMENTE del material. Sin material suficiente el generador contesta con lo que «sabe» el modelo (medido: en modulos sin material
// produjo preguntas completas con un contexto de 32 a 45 caracteres). Por debajo de este umbral NO se genera. Cuenta el texto del contexto sin las etiquetas «[Seccion: ...]».
export const MIN_MATERIAL_CHARS = 600;
export function hasEnoughMaterial(context: unknown): boolean {
  if (typeof context !== 'string') return false;
  return context.replace(/\[Secci[oó]n:[^\]]*\]/g, '').trim().length >= MIN_MATERIAL_CHARS;
}

export async function getRagContext(supabase: any, moduleId: string): Promise<string> {
  try {
    const hybrid = await retrieveContext(supabase, moduleId, { charLimit: RAG_CONTEXT_CHAR_LIMIT });
    if (hybrid && hybrid.context) {
      console.log(`[RAG] ${hybrid.mode}: ${hybrid.chunkIds.length} fragmentos, ${hybrid.variants} consultas${hybrid.scoped ? ", material vinculado" : ""}`);
      return hybrid.context;
    }
  } catch (e) {
    console.warn("[RAG_HYBRID_FAILED]", String((e as Error)?.message ?? e).slice(0, 200));
  }
  return getRagContextLegacy(supabase, moduleId);
}

// Camino anterior (vector puro con acotamiento y respaldos). Se conserva como red de seguridad.
export async function getRagContextLegacy(supabase: any, moduleId: string): Promise<string> {
  const { data: moduleRow } = await supabase
    .from('content_modules')
    .select('title, description, classroom_id, source_material_ids')
    .eq('id', moduleId)
    .single();

  if (!moduleRow) return '';

  const queryText = `${moduleRow.title}. ${moduleRow.description || ''}`.trim();
  const embedding = await generateEmbedding(queryText);
  const scopedMaterialIds: string[] = moduleRow.source_material_ids ?? [];

  // Sesion L: si el profesor vinculo materiales especificos a este modulo
  // (via /teacher/classrooms/[id]/objectives), el contexto se restringe a
  // ESOS materiales en vez de buscar en toda la clase — asi las preguntas de
  // un modulo puntual (ej: "Maximizacion de Utilidad") no se contaminan con
  // contenido de otros temas del mismo curso.
  //
  // Review 360 (2026-09-13): ese acotamiento se hacia tomando los primeros 12
  // chunks por chunk_index -- o sea el PRINCIPIO del documento, sin ninguna
  // relacion con el tema del modulo -- y ademas SALTANDOSE la busqueda
  // semantica. Medido en produccion: los 8 modulos de "Civilizaciones
  // Antiguas" comparten los mismos 3 materiales (87 chunks) y recibian los 8
  // el mismo contexto identico de 3706 chars (2 de 87 chunks = 2,3% del
  // material); los modulos de Grecia, Roma y Mitologia recibian 0 caracteres
  // del documento de Grecia y Roma. La pregunta "¿Que dios ayudo a Perseo a
  // matar a Medusa?" que quedo en lesson_questions no salia de ningun
  // material: salia del conocimiento parametrico del modelo, porque el
  // contexto no tenia una sola palabra sobre Grecia.
  //
  // Ahora el acotamiento se aplica COMO FILTRO de la busqueda semantica
  // (match_material_chunks_scoped, migracion 043) en vez de reemplazarla:
  // vincular material mejora la pertinencia en lugar de desactivar el RAG.
  if (embedding && scopedMaterialIds.length > 0) {
    const { data: scopedChunks } = await supabase.rpc('match_material_chunks_scoped', {
      query_embedding: embedding,
      material_ids: scopedMaterialIds,
      classroom_id_filter: moduleRow.classroom_id,
      match_count: RAG_MATCH_COUNT,
    });
    if (scopedChunks && scopedChunks.length > 0) {
      return joinChunksWithinLimit(scopedChunks.map((c: any) => c.content), RAG_CONTEXT_CHAR_LIMIT);
    }
  }

  if (embedding) {
    const { data: relevantChunks } = await supabase.rpc('match_material_chunks', {
      query_embedding: embedding,
      classroom_id_filter: moduleRow.classroom_id,
      match_count: RAG_MATCH_COUNT,
    });
    if (relevantChunks && relevantChunks.length > 0) {
      return joinChunksWithinLimit(relevantChunks.map((c: any) => c.content), RAG_CONTEXT_CHAR_LIMIT);
    }
  }

  // Sin embedding (Gemini caido o sin API key) pero con materiales vinculados:
  // se respeta al menos el acotamiento del profesor, aunque el orden ya no
  // pueda ser por relevancia. Es el unico camino que sigue usando chunk_index,
  // y solo como ultimo recurso -- nunca como comportamiento normal.
  if (scopedMaterialIds.length > 0) {
    const { data: scopedFallback } = await supabase
      .from('material_chunks')
      .select('content')
      .in('material_id', scopedMaterialIds)
      .order('chunk_index', { ascending: true })
      .limit(RAG_MATCH_COUNT);
    if (scopedFallback && scopedFallback.length > 0) {
      return joinChunksWithinLimit(scopedFallback.map((c: any) => c.content), RAG_CONTEXT_CHAR_LIMIT);
    }
  }

  const { data: material } = await supabase
    .from('teaching_materials')
    .select('id')
    .eq('classroom_id', moduleRow.classroom_id)
    .eq('processing_status', 'completed')
    .limit(1)
    .single();

  if (material?.id) {
    const { data: chunks } = await supabase
      .from('material_chunks')
      .select('content')
      .eq('material_id', material.id)
      .limit(5);
    if (chunks && chunks.length > 0) {
      return joinChunksWithinLimit(chunks.map((c: any) => c.content), RAG_CONTEXT_CHAR_LIMIT);
    }
  }

  return moduleRow.description || '';
}

// Los 5 tipos base tienen un nombre en español (usado en la instruccion de
// "genera N preguntas de tipo X", mas legible para el prompt) distinto del
// valor real que debe llevar el campo "type" del JSON (en ingles, fijo por
// el resto del codigo -- isValidQuestion, normalizeGeneratedQuestion,
// componentes de render). Verificado en vivo (Sesion L, corrida post-fix):
// sin esta aclaracion explicita, Cohere a veces copia el nombre en español
// de la instruccion al campo "type" (ej: {"type":"conectar_conceptos",...}
// en vez de {"type":"match",...}), lo que isValidQuestion rechaza como
// "Tipo de pregunta desconocido" y tira toda la pregunta. Los tipos de
// minijuego no tienen este problema porque su nombre en español == su
// "type" JSON.
const SPANISH_TO_JSON_TYPE: Record<string, string> = {
  opcion_multiple: 'multiple_choice',
  verdadero_falso: 'true_false',
  completar_frase: 'fill_blank',
  conectar_conceptos: 'match',
  respuesta_corta: 'short_answer',
};

// Genera la linea de instruccion para un tipo de pregunta, aclarando
// explicitamente cual es el valor correcto del campo "type" cuando el
// nombre en español difiere del valor JSON (ver SPANISH_TO_JSON_TYPE).
export function typeInstructionLine(key: string, count: number): string {
  const jsonType = SPANISH_TO_JSON_TYPE[key];
  const typeNote = jsonType ? ` (el campo "type" del JSON DEBE ser exactamente "${jsonType}", nunca "${key}")` : '';
  return `- ${count} pregunta(s) de tipo "${key}"${typeNote}, con este formato JSON: ${jsonFormats[key]}`;
}

export const jsonFormats: Record<string, string> = {
  opcion_multiple: '{"type":"multiple_choice","q":"pregunta","opts":["A. op1","B. op2","C. op3","D. op4"],"ok":0,"exp":"explicacion","concept_tag":"identificador_snake_case"}',
  verdadero_falso: '{"type":"true_false","q":"afirmacion","ok":true,"exp":"explicacion","concept_tag":"identificador_snake_case"}',
  completar_frase: '{"type":"fill_blank","q":"La escritura cuneiforme surgio en ___ para registrar transacciones comerciales","answers":["Mesopotamia"],"exp":"explicacion","concept_tag":"identificador_snake_case"}',
  conectar_conceptos: '{"type":"match","q":"Conecta cada concepto con su definicion","pairs":[{"term":"concepto","def":"definicion"}],"exp":"explicacion","concept_tag":"identificador_snake_case"}',
  respuesta_corta: '{"type":"short_answer","q":"¿Cual fue el aporte matematico mas importante de la India antigua?","keywords":["cero","sistema decimal","numeros"],"exp":"explicacion","concept_tag":"identificador_snake_case"}',
  el_descifrador: '{"type":"el_descifrador","q":"Descifra la palabra clave","word_to_guess":"ESCRIBA","initial_clue":"Funcionario que registraba documentos oficiales en civilizaciones antiguas","hints":["Era responsable de mantener registros y documentos publicos","Sin esta profesion no habria constancia de leyes ni tratados","Viene del latin scribere, que significa escribir"],"exp":"explicacion pedagogica de por que este concepto importa","concept_tag":"identificador_snake_case"}',
  linea_del_tiempo: '{"type":"linea_del_tiempo","q":"Ordena estos eventos cronologicamente","items":[{"id":1,"text":"evento mas antiguo","correct_position":1,"year":"opcional"},{"id":2,"text":"segundo evento","correct_position":2,"year":"opcional"},{"id":3,"text":"tercer evento","correct_position":3,"year":"opcional"}],"exp":"explicacion pedagogica de por que este orden importa","concept_tag":"identificador_snake_case"}',
  categorias_rapidas: '{"type":"categorias_rapidas","q":"Clasifica estos elementos en su categoria correcta","categories":["Categoria A","Categoria B","Categoria C"],"items":[{"id":1,"text":"elemento 1","correct_category":"Categoria A"},{"id":2,"text":"elemento 2","correct_category":"Categoria B"},{"id":3,"text":"elemento 3","correct_category":"Categoria C"},{"id":4,"text":"elemento 4","correct_category":"Categoria A"}],"time_limit_seconds":60,"exp":"explicacion pedagogica de por que esta clasificacion importa","concept_tag":"identificador_snake_case"}',
  flashcard_rapida: '{"type":"flashcard_rapida","q":"Encuentra los pares relacionados","flash_pairs":[{"id":1,"card1":"concepto 1","card2":"su definicion o relacion"},{"id":2,"card1":"concepto 2","card2":"su definicion o relacion"},{"id":3,"card1":"concepto 3","card2":"su definicion o relacion"},{"id":4,"card1":"concepto 4","card2":"su definicion o relacion"}],"exp":"explicacion pedagogica de por que estas asociaciones importan","concept_tag":"identificador_snake_case"}',
  impostor_cognitivo: '{"type":"impostor_cognitivo","q":"Encuentra la afirmacion falsa","context":"Breve introduccion o escenario para situar al estudiante","statements":[{"id":1,"text":"afirmacion verdadera 1","is_impostor":false},{"id":2,"text":"afirmacion verdadera 2","is_impostor":false},{"id":3,"text":"afirmacion falsa pero plausible","is_impostor":true}],"exp":"explicacion detallada de por que la afirmacion falsa es incorrecta y cual es la verdad academica","concept_tag":"identificador_snake_case"}',
  alquimia_conceptual: '{"type":"alquimia_conceptual","q":"Encuentra el puente logico","fusion_title":"nombre creativo de la combinacion","element_a":"concepto base A","element_b":"concepto aplicado B","alchemy_enigma":"planteamiento que desafia al usuario a encontrar el eslabon entre A y B","bridge_options":[{"id":"X","text":"opcion correcta que explica la fusion","is_correct":true},{"id":"Y","text":"distractor con logica inversa","is_correct":false},{"id":"Z","text":"distractor superficial sin rigor","is_correct":false}],"exp":"el concepto de nivel superior que se desbloquea, en 2 frases","concept_tag":"identificador_snake_case"}',
  cuarto_crisis: '{"type":"cuarto_crisis","q":"Resuelve la crisis antes de que se acabe el tiempo","crisis_scenario":"descripcion narrativa del problema urgente en un parrafo","telemetry_data":["sintoma o metrica 1","sintoma o metrica 2","sintoma o metrica 3"],"interventions":[{"action_code":"ALPHA","description":"protocolo correcto basado en la teoria exacta","is_solution":true,"consequence":"Crisis evitada, explicacion de por que funciono"},{"action_code":"BETA","description":"accion paliativa que solo oculta el sintoma","is_solution":false,"consequence":"Error, el sistema colapsa despues, por que no basto"},{"action_code":"GAMMA","description":"accion erronea comun de novatos","is_solution":false,"consequence":"Explosion, el error se amplifico, por que fue incorrecto"}],"exp":"explicacion tecnica de por que los datos apuntaban a esa solucion","concept_tag":"identificador_snake_case"}',
  juicio_conocimiento: '{"type":"juicio_conocimiento","q":"Encuentra el fraude intelectual en el testimonio","case_file":"contexto del caso de estudio","expert_testimony":[{"paragraph_id":1,"text":"declaracion introductoria con datos correctos"},{"paragraph_id":2,"text":"declaracion con el fraude oculto (falacia o error sutil)"},{"paragraph_id":3,"text":"declaracion de cierre que se apoya en los parrafos anteriores"}],"guilty_paragraph_id":2,"cross_examination_tip":"pequeña pista inicial para orientar al usuario","exp":"explicacion magistral de por que ese parrafo es un fraude conceptual y que ley teorica viola","concept_tag":"identificador_snake_case"}',
};

// SOLO SI aplica (ver arriba): en que condiciones tiene sentido pedirle a
// Cohere ese tipo de minijuego para el tema dado.
export const MINIGAME_RULES: Record<string, string> = {
  el_descifrador: 'SOLO SI el tema tiene un termino o palabra clave clara para adivinar (ej: un concepto, un nombre propio, un invento)',
  linea_del_tiempo: 'SOLO SI el tema tiene una secuencia cronologica o de pasos clara (ej: eventos historicos, etapas de un proceso, ciclo biologico)',
  categorias_rapidas: 'SOLO SI el tema tiene una clasificacion o taxonomia clara con 3-4 categorias y varios elementos por categoria (ej: tipos de organismos, categorias historicas, clases de algo)',
  flashcard_rapida: 'SOLO SI el tema tiene pares claros de conceptos asociados (ej: termino-definicion, causa-efecto, pais-capital, organo-funcion)',
  impostor_cognitivo: 'SOLO SI el tema tiene datos, leyes o hechos precisos sobre los que se puede construir una afirmacion falsa pero plausible (confundir causa/efecto, invertir un dato, un error comun de estudiantes)',
  alquimia_conceptual: 'SOLO SI el tema tiene un concepto base (teorico) y una aplicacion avanzada o aparentemente inconexa que se pueda conectar mediante una ley, propiedad o herramienta especifica del tema',
  cuarto_crisis: 'SOLO SI el tema tiene un concepto cuya mala aplicacion pueda describirse como una falla o problema con sintomas identificables y una solucion tecnica clara',
  juicio_conocimiento: 'SOLO SI el tema tiene una tesis o argumento donde se pueda insertar un error metodologico o conceptual sutil pero identificable (paso logico mal hecho, asuncion falsa, dato invertido)',
};

// Fase post-piloto (post-auditoria): en la corrida real de Sesion L sobre
// Microeconomia I, el juez LLM (ver judge.ts) rechazo 84-100% de las
// preguntas en los modulos donde alcanzo a correr completo. Verificacion
// manual de 5 rechazos confirmo que el juez tenia razon en todos: Cohere
// introducia conceptos que NO estaban en el material fuente (Cobb-Douglas,
// Lagrange, impuestos, funciones de produccion de OTRO modulo) y en un
// caso genero una respuesta "correcta" objetivamente falsa segun el propio
// material. Este bloque instruye explicitamente contra eso -- antes el
// prompt solo decia "usa el contenido del material" de forma implicita,
// sin prohibir expresamente inventar mas alla de el.
export const ANTI_HALLUCINATION_BLOCK = `REGLA DE ANCLAJE AL MATERIAL (la mas importante de todas):
Cada pregunta, cada respuesta correcta y cada explicacion deben poder verificarse LITERALMENTE contra el CONTENIDO DEL MATERIAL de arriba. Esta terminantemente PROHIBIDO:
- Introducir conceptos, formulas, nombres o datos que no aparezcan en el material (ej: si el material no menciona "Cobb-Douglas", "Lagrange" o "impuestos", NO generes preguntas sobre eso, aunque sean temas relacionados o que tu conocimiento general asocie con la materia).
- Dar como "correcta" una respuesta que no se pueda confirmar leyendo el material tal cual esta escrito.
- Rellenar huecos de contenido con conocimiento general del tema en vez de dejar ese aspecto fuera.
Si el material no alcanza para generar la cantidad pedida de preguntas de calidad, genera menos preguntas antes que inventar contenido — es preferible un pool mas chico y 100% verificable que uno completo con datos inventados.`;

export const MINIGAME_TYPE_RULES_TEXT = `
- el_descifrador: "word_to_guess" debe ser UNA sola palabra en MAYUSCULAS sin acentos ni espacios, tomada del CONTENIDO DEL MATERIAL de arriba (nunca copies "ESCRIBA" del ejemplo de formato, es solo ilustrativo); si el termino tiene varias palabras, usa la mas importante. "hints" debe tener EXACTAMENTE 3 pistas progresivas (la primera vaga, la ultima casi obvia).
- linea_del_tiempo: "items" debe tener entre 3 y 5 eventos/pasos reales del CONTENIDO DEL MATERIAL, cada uno con "correct_position" empezando en 1 y sin saltos ni repeticiones; "year" es opcional (solo si el material lo menciona explicitamente, si no dejalo vacio).
- categorias_rapidas: "categories" debe tener entre 3 y 4 categorias reales del CONTENIDO DEL MATERIAL; "items" debe tener entre 6 y 8 elementos en total, con al menos 2 elementos por categoria y "correct_category" que coincida EXACTAMENTE (mismo texto) con uno de los valores de "categories".
- flashcard_rapida: "flash_pairs" debe tener entre 6 y 8 pares reales del CONTENIDO DEL MATERIAL (concepto + su definicion/relacion/causa-efecto), cada "card1"/"card2" corto (maximo 6 palabras) para que quepan en una tarjeta.
- impostor_cognitivo: "statements" debe tener EXACTAMENTE 3 afirmaciones cortas sobre el CONTENIDO DEL MATERIAL: 2 con "is_impostor":false (verdaderas, precisas) y 1 con "is_impostor":true (falsa pero plausible, nunca obviamente absurda).
- alquimia_conceptual: "element_a" y "element_b" deben ser dos conceptos reales y distintos del CONTENIDO DEL MATERIAL; "bridge_options" debe tener EXACTAMENTE 3 opciones, solo una con "is_correct":true.
- cuarto_crisis: "telemetry_data" debe tener EXACTAMENTE 3 sintomas concretos derivados del CONTENIDO DEL MATERIAL; "interventions" debe tener EXACTAMENTE 3 protocolos con action_code "ALPHA","BETA","GAMMA" (en ese orden), solo "ALPHA" con "is_solution":true.
- juicio_conocimiento: "expert_testimony" debe tener EXACTAMENTE 3 parrafos numerados 1,2,3 sobre el CONTENIDO DEL MATERIAL; "guilty_paragraph_id" debe apuntar al parrafo con el error oculto (nunca el parrafo 1).`;

// Normaliza la respuesta cruda de Cohere para un minijuego al shape anidado
// game_type/game_data que usan todos los componentes de minijuego.
export function normalizeGeneratedQuestion(q: any): any {
  if (q.type === 'el_descifrador') {
    const { word_to_guess, initial_clue, hints, ...rest } = q;
    return { ...rest, game_type: 'el_descifrador', game_data: { word_to_guess, initial_clue, hints, pedagogical_feedback: q.exp } };
  }
  if (q.type === 'linea_del_tiempo') {
    const { items, ...rest } = q;
    return { ...rest, game_type: 'linea_del_tiempo', game_data: { items, pedagogical_feedback: q.exp } };
  }
  if (q.type === 'categorias_rapidas') {
    const { categories, items, time_limit_seconds, ...rest } = q;
    return { ...rest, game_type: 'categorias_rapidas', game_data: { categories, items, time_limit_seconds, pedagogical_feedback: q.exp } };
  }
  if (q.type === 'flashcard_rapida') {
    const { flash_pairs, ...rest } = q;
    return { ...rest, game_type: 'flashcard_rapida', game_data: { pairs: flash_pairs, pedagogical_feedback: q.exp } };
  }
  if (q.type === 'impostor_cognitivo') {
    const { context, statements, ...rest } = q;
    return { ...rest, game_type: 'impostor_cognitivo', game_data: { context, statements, exposicion_del_impostor: q.exp } };
  }
  if (q.type === 'alquimia_conceptual') {
    const { fusion_title, element_a, element_b, alchemy_enigma, bridge_options, ...rest } = q;
    return { ...rest, game_type: 'alquimia_conceptual', game_data: { fusion_title, element_a, element_b, alchemy_enigma, bridge_options, unlocked_knowledge: q.exp } };
  }
  if (q.type === 'cuarto_crisis') {
    const { crisis_scenario, telemetry_data, interventions, ...rest } = q;
    return { ...rest, game_type: 'cuarto_crisis', game_data: { crisis_scenario, telemetry_data, interventions, post_mortem_report: q.exp } };
  }
  if (q.type === 'juicio_conocimiento') {
    const { case_file, expert_testimony, guilty_paragraph_id, cross_examination_tip, ...rest } = q;
    return { ...rest, game_type: 'juicio_conocimiento', game_data: { case_file, expert_testimony, guilty_paragraph_id, cross_examination_tip, verdict_explanation: q.exp } };
  }
  return q;
}

// Escapa backslashes invalidos para JSON.parse. Los prompts piden LaTeX
// (\frac{}{}, \partial, etc, ver instruccion de NOTACION MATEMATICA en
// route.ts/regeneratePool.ts) y Cohere frecuentemente devuelve esos
// backslashes SIN escaparlos para el string JSON que los contiene -- "\f"
// (de \frac), "\p" (de \partial) no son secuencias de escape validas en
// JSON (los unicos validos son \" \\ \/ \b \f \n \r \t \uXXXX), asi que
// JSON.parse tira SyntaxError y toda la pregunta se pierde. Verificado en
// vivo: el modulo con mas LaTeX (Lagrange, Cobb-Douglas, derivadas
// parciales) fallaba el 100% de las veces por esto, con finish_reason
// COMPLETE (no era truncamiento). Duplicamos cualquier backslash que no
// inicie una secuencia de escape valida, ANTES del parseo.
// (La logica vive en src/lib/json/latexJson.ts, compartida con el generador de fichas.)

// Extrae las preguntas de la respuesta del modelo de forma tolerante. Acepta:
//   - { "questions": [...] } (lo que pide el prompt) o { "preguntas": [...] };
//   - una LISTA suelta [ {...}, {...} ];
//   - UN SOLO objeto de pregunta { "type": ..., "q": ... }.
// con o sin fences de markdown (```json ... ```) y con texto antes o despues.
//
// Por que las formas sueltas: medido el 2026-10-27 con Gemini 3.5 Flash-Lite, al pedir pocas preguntas (1 a 3) NO devuelve {"questions": [...]}: con 1 devuelve el
// objeto de la pregunta y con 2 o 3 una lista. Antes eso daba null -> "respuesta ilegible" en 1-2 s -> la generacion caia al respaldo (Cohere, de menor calidad).
// Con 8 preguntas respondia siempre con { "questions": [...] }.
function parseLenient(src: string): unknown {
  // Las formulas $...$ llevan barras simples (\frac, \beta, \times): se protegen ANTES de parsear, porque JSON.parse las convertiria en silencio en saltos de pagina /
  // retrocesos / tabulaciones (ver latexJson.ts). Reintento con el resto de barras sueltas saneadas antes de rendirse.
  const protectedJson = protectLatexBackslashes(src);
  try {
    return JSON.parse(protectedJson);
  } catch {
    try {
      return JSON.parse(escapeInvalidJsonBackslashes(protectedJson));
    } catch {
      return undefined;
    }
  }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function questionsFrom(parsed: unknown): any[] | null {
  if (Array.isArray(parsed)) return parsed.length > 0 && parsed.every(isPlainObject) ? parsed : parsed.length === 0 ? parsed : null;
  if (!isPlainObject(parsed)) return null;
  if (Array.isArray(parsed.questions)) return parsed.questions;
  if (Array.isArray(parsed.preguntas)) return parsed.preguntas;
  if (typeof parsed.type === 'string' && typeof parsed.q === 'string') return [parsed]; // una sola pregunta
  return null;
}

export function extractJsonQuestions(text: string): any[] | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced ? fenced[1] : text).trim();
  // 1) todo el texto es JSON (objeto o lista)
  let found = questionsFrom(parseLenient(candidate));
  if (found) return found;
  // 2) un objeto dentro de texto con otras cosas alrededor
  const obj = candidate.match(/\{[\s\S]*\}/);
  if (obj) {
    found = questionsFrom(parseLenient(obj[0]));
    if (found) return found;
  }
  // 3) una lista dentro de texto con otras cosas alrededor
  const arr = candidate.match(/\[[\s\S]*\]/);
  if (arr) {
    found = questionsFrom(parseLenient(arr[0]));
    if (found) return found;
  }
  return null;
}

// Hay al menos un proveedor con el que generar preguntas.
export function hasGenerationProvider(): boolean {
  return !!process.env.COHERE_API_KEY || !!process.env.GEMINI_API_KEY || hasProviderFor('generation');
}

// QUIEN GENERA PRIMERO. Por defecto Cohere (Aya Expanse 32B) y la pasarela de IA solo de respaldo. Con GENERATION_PRIMARY=gateway la pasarela va PRIMERO
// (con AI_PROFILE=paid, Gemini 3.5 Flash-Lite) y Cohere queda de respaldo si la pasarela no da suficientes preguntas. Motivo (medido el 2026-10-27 sobre 5 modulos,
// mismo juez con segunda opinion): las preguntas de Cohere pasaban el juez a la primera el 30 % de las veces (54 % tras reparar); las de Gemini 3.5 Flash-Lite, el 86 %
// (98 % tras reparar). Ver evals/README.md y docs/IA_MODELOS_Y_PRESUPUESTO.md. Reversible: quitar la variable.
export type GenerationPrimary = 'cohere' | 'gateway';
export const generationPrimary = (env: Record<string, string | undefined> = process.env): GenerationPrimary =>
  env.GENERATION_PRIMARY?.trim().toLowerCase() === 'gateway' ? 'gateway' : 'cohere';

let warnedNotGemini = false;

// Genera preguntas por la pasarela de IA (src/lib/ai/gateway), donde Cohere es un proveedor mas: recorre la cadena de generacion con cortacircuito y orden
// adaptativo, y conserva la MEJOR respuesta (la calidad es la fraccion de lo pedido que llego; desde el 70 % se acepta sin seguir probando).
//   - Por defecto Cohere va PRIMERO; con GENERATION_PRIMARY=gateway, ULTIMO.
//   - Cohere reintenta con espera ante fallos pasajeros o respuestas cortas: 2 intentos si hay respaldo (esperar mas a un proveedor caido cuesta mas que
//     cambiar), 3 si es el unico. Si su cuota diaria/mensual se agoto (y la salud persistente esta activa) ni se intenta.
//   - El prompt ya pide JSON con {"questions":[...]} y el parser es el de siempre (extractJsonQuestions, con la proteccion de LaTeX de latexJson.ts), asi
//     que el resto del pipeline (validacion, tipos permitidos, guardado) no cambia.
// Medido el 2026-11-30 sobre 3 modulos reales (juez con segunda opinion): Gemini 3.5 Flash 96 % aprobadas, 3.5 Flash-Lite 79 %, Cohere 75 %. Flash va PRIMERO; Cohere y el resto de la cadena quedan de
// respaldo en el orden que diga GENERATION_PRIMARY. AI_CHAIN_GENERATION manda sobre esto, y sin llave de Gemini todo queda como antes.
export const GENERATION_QUALITY_MODEL = 'gemini-3.5-flash';

export function questionChain(env: Record<string, string | undefined> = process.env): Candidate[] {
  const gatewayFirst = generationPrimary(env) === 'gateway' && hasProviderFor('generation', env);
  const base = chainWithCohere('generation', gatewayFirst ? 'last' : 'first', env);
  if (env.AI_CHAIN_GENERATION?.trim() || !env.GEMINI_API_KEY) return base;
  const head: Candidate = { provider: 'gemini', model: env.GENERATION_MODEL?.trim() || GENERATION_QUALITY_MODEL };
  return [head, ...base.filter((c) => !(c.provider === head.provider && c.model === head.model))];
}

export interface GenerationOptions {
  onServed?: (s: { provider: string; model: string; fallback: boolean }) => void; // quien escribio, para el registro
  teacherCreating?: boolean; // el profesor esta creando la clase: se reintenta el modelo preferido antes de bajar a un respaldo
}

export async function callCohere(prompt: string, expectedCount?: number, opts: GenerationOptions = {}): Promise<any[] | null> {
  const fallbackAvailable = hasProviderFor('generation');
  const gatewayFirst = generationPrimary() === 'gateway' && fallbackAvailable;

  if (gatewayFirst && (process.env.AI_CHAIN_GENERATION?.trim() || !process.env.GEMINI_API_KEY)) {
    const first = chainFor('generation')[0];
    if (first && first.provider !== 'gemini' && !warnedNotGemini) {
      warnedNotGemini = true;
      console.warn(`[GENERATION] GENERATION_PRIMARY=gateway, pero la cadena de generacion empieza por ${first.provider}/${first.model}, no por Gemini: pon AI_PROFILE=paid o AI_CHAIN_GENERATION=gemini:gemini-3.5-flash-lite`);
    }
  }

  const chain = questionChain();
  if (chain.length === 0) return null;
  const cohereTries = gatewayFirst || fallbackAvailable ? 2 : 3;

  const r = await routeText<any[]>({
    task: 'generation',
    prompt,
    maxTokens: 6000, // Cohere lo recorta solo a su maximo (4096)
    json: true,
    chain,
    // Con el profesor: dos intentos al preferido y 70 s por llamada, para que preferido y respaldo quepan en los 300 s de la funcion.
    timeoutMs: opts.teacherCreating ? 70_000 : undefined,
    maxAttempts: 5,
    attemptsPerCandidate: (c) => (c.provider === 'cohere' ? cohereTries : opts.teacherCreating && c.provider === chain[0].provider && c.model === chain[0].model ? 2 : 1),
    validate: (text) => {
      const questions = extractJsonQuestions(text);
      if (!questions || questions.length === 0) return null;
      return { value: questions, quality: expectedCount ? Math.min(1, questions.length / expectedCount) : 1 };
    },
    acceptQuality: 0.7,
  });

  if (!r.ok) {
    console.warn(`[callCohere] sin proveedor utilizable (${r.reason}): ${describeAttempts(r.attempts)}`);
    return null;
  }
  if (r.provider !== chain[0].provider) console.log(`[LLM_FALLBACK] generacion servida por ${r.provider}/${r.model}: ${r.value.length} preguntas (${describeAttempts(r.attempts)})`);
  else if (r.attempts.length > 1) console.log(`[callCohere] ${describeAttempts(r.attempts)}`);
  opts.onServed?.({ provider: r.provider, model: r.model, fallback: r.provider !== chain[0].provider || r.model !== chain[0].model });
  return r.value;
}
