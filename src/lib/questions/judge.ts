// Fase 1.3 (post-auditoria, Protocolos 7.3 simplificado + 7.5): juez LLM
// asincrono sobre preguntas ya generadas.
//
// Corre DESPUES de la generacion bulk (nunca bloquea al estudiante/profesor
// mientras se genera): revisa cada pregunta con una rubrica fija y devuelve
// un veredicto. Usa Gemini Flash a proposito -- un proveedor DISTINTO al
// generador (Cohere/Aya) -- para no heredar el mismo sesgo de "esto se ve
// bien" que tendria el mismo modelo evaluando su propio trabajo.

// gemini-2.0-flash devolvia 429 RESOURCE_EXHAUSTED con limit:0 en la
// verificacion en vivo (Sesion L, corrida real sobre Microeconomia I) --
// no es cuota agotada por uso, esa key nunca tuvo acceso free tier a ese
// modelo especifico. gemini-2.5-flash SI respondio correctamente con la
// misma key (verificado con una llamada directa). Mismo modelo que ya usa
// textProcessing.ts para deteccion de temas, asi que el proyecto ya
// depende de que este disponible.
// Las mismas reglas de formato que se le dan a Cohere para GENERAR minijuegos
// se le dan a Gemini para JUZGARLOS: un solo punto de verdad, asi que ajustar
// una regla cambia generacion y verificacion a la vez y no pueden divergir.
import { MINIGAME_TYPE_RULES_TEXT } from '@/lib/questions/cohereGeneration';
import { routeText, describeAttempts, chainFor, sharedHealth } from '@/lib/ai/gateway';
import { geminiGenerate, resetGeminiHealth } from '@/lib/ai/geminiDirect';
import { judgeScopeBlock, type ModuleScope } from '@/lib/questions/moduleScope';

// El modelo del juez sale de src/lib/ai/geminiModels.ts (perfil AI_PROFILE o GEMINI_MODEL_JUDGE); si no esta disponible, geminiGenerate
// prueba los de respaldo (GEMINI_MODEL_FALLBACKS).

export type JudgeVerdict = 'pass' | 'fail' | 'review';

export interface JudgeResult {
  verdict: JudgeVerdict;
  reason: string;
}

// Rubrica deliberadamente concreta y falsable ("¿esto se puede verificar
// contra el texto?"), no "¿es esta pregunta buena?" -- un LLM-juez con
// criterios vagos tiende a aprobar casi todo o a ser arbitrariamente
// estricto. Los criterios 1/2 (ancorage y respuesta unica) son los que
// determinan fail -- son objetivamente verificables contra el material
// fuente. 3/4/5 determinan review -- son mas de juicio, un humano decide.
// Exportada junto con questionToText para que scripts/judge-local.ts (juez
// offline sobre Ollama, para no depender de la cuota gratuita de Gemini)
// pueda reusar exactamente la misma rubrica y formato de pregunta sin
// duplicarlos -- un cambio a la rubrica aplica a ambos jueces automaticamente.
export const RUBRIC = `Evalua cada pregunta de evaluacion educativa contra estos criterios:

1. ANCLAJE: la pregunta y su respuesta correcta se pueden verificar contra el MATERIAL FUENTE dado (no inventa datos que no estan ahi).
2. RESPUESTA UNICA: para multiple_choice/true_false, exactamente una opcion es correcta sin ambiguedad; para fill_blank/short_answer, la respuesta esperada es especifica y verificable.
3. SIN PISTAS ACCIDENTALES: los distractores (opciones incorrectas) son plausibles, no obviamente falsos por redaccion (ej: mucho mas largos/cortos que la correcta, o con errores gramaticales que los delatan).
4. CLARIDAD: el enunciado es comprensible sin ambiguedad de interpretacion.
5. NIVEL: la dificultad es razonable para el nivel declarado (no trivial, no imposible sin el material).
6. ESTRUCTURA DEL MINIJUEGO (solo si la pregunta trae "Datos del minijuego"): esos datos cumplen las reglas de formato de su tipo, listadas abajo. Para un minijuego, los criterios 1 y 2 se evaluan sobre los datos del minijuego (escenarios, afirmaciones, items, pares), NO sobre el campo "Pregunta", que suele ser solo un titulo generico como "Encuentra el puente logico".

REGLAS DE FORMATO POR TIPO DE MINIJUEGO (para el criterio 6):${MINIGAME_TYPE_RULES_TEXT}

Da un veredicto por pregunta:
- "pass": cumple todos los criterios que le apliquen.
- "fail": viola el criterio 1, 2 o 6 (dato inventado, respuesta ambigua/incorrecta, o minijuego con datos incompletos/mal formados) -- estos son los mas graves, nunca deben llegar al estudiante.
- "review": viola 3, 4 o 5 pero no 1/2/6 -- probablemente utilizable pero conviene que un humano lo confirme.`;

// CRITERIO "SUBJECT" (por defecto desde 2026-10-27, decision del dueño: opcion 2): el juez verifica que la pregunta sea CORRECTA y util para el
// curso, no que su concepto aparezca literalmente en el material subido. Motivo (medido con eval:judge sobre 26 preguntas etiquetadas por el
// profesor): con el criterio de anclaje el juez rechazo las 11 preguntas que el profesor aprobo; 6 a 8 de esos rechazos eran "el concepto no
// aparece en el material fuente" sobre preguntas correctas de la materia. El criterio anterior sigue disponible con JUDGE_CRITERION=material.
export const RUBRIC_SUBJECT = `Evalua cada pregunta de evaluacion educativa contra estos criterios. El MATERIAL DE REFERENCIA es el material del curso, pero NO es la unica fuente valida: una pregunta puede evaluar un concepto correcto de la materia aunque ese concepto no aparezca literalmente en el material.

1. CORRECCION (el criterio mas importante): la respuesta marcada como correcta ES verdadera segun el conocimiento establecido de la materia. Verificala TU de forma independiente (razona, calcula, comprueba cada opcion); no des por buena la explicacion que trae la propia pregunta. Si el material de referencia dice algo que CONTRADICE la respuesta marcada, la pregunta falla: ante un conflicto manda el material del curso.
2. RESPUESTA UNICA: para multiple_choice/true_false, exactamente una opcion es correcta sin ambiguedad; para fill_blank/short_answer, la respuesta esperada es especifica y verificable.
3. AUTOCONTENIDA: se puede responder solo con lo que la pregunta da y el conocimiento de la materia. Falla si depende de algo que el estudiante no tiene (un video, una imagen, "el texto anterior", un dato que no se da).
4. PERTINENCIA: el tema es coherente con el material del curso (la misma materia y tema). NO hace falta que el concepto aparezca literalmente en el material: un concepto correcto y propio de la materia es valido. Solo es un problema si no tiene relacion alguna con el tema del material.
5. SIN PISTAS ACCIDENTALES: los distractores (opciones incorrectas) son plausibles, no obviamente falsos por redaccion (ej: mucho mas largos/cortos que la correcta, o con errores gramaticales que los delatan).
6. CLARIDAD: el enunciado es comprensible sin ambiguedad de interpretacion.
7. NIVEL: la dificultad es razonable para el nivel declarado (no trivial, no imposible).
8. ESTRUCTURA DEL MINIJUEGO (solo si la pregunta trae "Datos del minijuego"): esos datos cumplen las reglas de formato de su tipo, listadas abajo. Para un minijuego, los criterios 1 y 2 se evaluan sobre los datos del minijuego (escenarios, afirmaciones, items, pares), NO sobre el campo "Pregunta", que suele ser solo un titulo generico.

REGLAS DE FORMATO POR TIPO DE MINIJUEGO (para el criterio 8):${MINIGAME_TYPE_RULES_TEXT}

Da un veredicto por pregunta:
- "pass": cumple todos los criterios que le apliquen, y TU verificaste que la respuesta marcada es correcta.
- "fail": viola con seguridad el criterio 1, 2, 3 u 8 (respuesta marcada falsa o ambigua, depende de un recurso que el estudiante no tiene, o minijuego con datos incompletos o mal formados) -- estos son los mas graves, nunca deben llegar al estudiante.
- "review": no puedes verificar con seguridad que la respuesta es correcta, o viola 4, 5, 6 o 7 -- un humano debe confirmarlo.
Que un concepto NO aparezca en el material de referencia NO es motivo de "fail": si tu verificas que es correcto, es "pass"; si no estas seguro, "review".`;

export type JudgeCriterion = 'subject' | 'material';
// Por defecto 'subject'. JUDGE_CRITERION=material vuelve al criterio de anclaje al material subido.
export const judgeCriterion = (env: Record<string, string | undefined> = process.env): JudgeCriterion =>
  env.JUDGE_CRITERION?.trim().toLowerCase() === 'material' ? 'material' : 'subject';
// RUBRICA v2 (APAGADA por defecto; se enciende con JUDGE_RUBRIC=v2 solo si la medicion lo respalda). Nace de la revision EXTERNA de 79 preguntas (docs/IA_ARQUITECTURA_DE_MEMORIAS.md §13): el juez de la app
// dejo pasar defectos en ~27 % de lo que aprobo, casi todos de calificacion o de enunciado. Estas comprobaciones se AGREGAN a la rubrica; no quitan ninguna. Se mide en una ronda nueva (no en las preguntas que
// la inspiraron).
export const RUBRIC_V2_EXTRA = `

COMPROBACIONES ADICIONALES (revisa cada una antes de dar "pass"):
a. CALIFICACION: en completar (fill_blank) el estudiante debe escribir TODAS las respuestas aceptadas; si la lista son sinonimos o alternativas, o la respuesta esperada es una frase larga con otras formas igual de correctas (otro nombre valido del mismo concepto, «0» frente a «cero»), da "review" o "fail". En respuesta corta, el numero de cosas que pide el enunciado debe coincidir con el numero de palabras clave.
b. FIGURAS: si el enunciado, las opciones o los pares usan etiquetas de una grafica o figura que no se dan («cesta A», «punto B», «la figura»), da "fail" (criterio 3).
c. COPIA LITERAL: si una opcion o el enunciado copia una frase del material que no se entiende o parece un error de extraccion (p. ej. «(excepto negativos)»), da "review" (criterio 6).
d. EMPAREJAR: si dos definiciones son equivalentes entre si (dos nombres del mismo concepto), da "review" (criterio 2).
e. SUPUESTOS Y SIGNOS: si la conclusion solo vale con un supuesto que el enunciado no da (p. ej. preferencias monotonas), o depende del signo de una pendiente o elasticidad sin precisar «en valor absoluto», da "review".
f. EXPLICACION: si la explicacion contradice la respuesta marcada o trae una formula o un calculo incorrecto, da "fail" (criterio 1).
g. VERDADERO/FALSO: si un absoluto («ninguna», «siempre», «nunca») delata la respuesta sin saber el tema, da "review" (criterio 5).`;

export const rubricFor = (c: JudgeCriterion = judgeCriterion(), env: Record<string, string | undefined> = process.env): string => {
  const base = c === 'material' ? RUBRIC : RUBRIC_SUBJECT;
  return env.JUDGE_RUBRIC?.trim().toLowerCase() === 'v2' ? base + RUBRIC_V2_EXTRA : base;
};
export const sourceHeader = (c: JudgeCriterion = judgeCriterion()): string =>
  c === 'material' ? 'MATERIAL FUENTE:' : 'MATERIAL DE REFERENCIA DEL CURSO (puede no contener todo lo que la pregunta evalua):';

// El juez debe leer TODO lo que leyo el generador (RAG_CONTEXT_CHAR_LIMIT; judge.test.ts comprueba que coinciden). Cortaba a 6000 (lote) y 4000 (una sola) y daba por
// inexistentes datos que si estaban en el material (prueba del 2026-12-04: lineas del tiempo y afirmaciones correctas rechazadas).
export const JUDGE_SOURCE_LIMIT = 16000;

export function questionToText(q: any): string {
  const parts = [`Tipo: ${q.type}`, `Pregunta: ${q.q}`];
  if (q.opts) parts.push(`Opciones: ${JSON.stringify(q.opts)}`);
  if (q.ok !== null && q.ok !== undefined) parts.push(`Respuesta correcta (indice/bool): ${JSON.stringify(q.ok)}`);
  if (q.answers) parts.push(`Respuestas aceptadas: ${JSON.stringify(q.answers)}`);
  if (q.pairs) parts.push(`Pares: ${JSON.stringify(q.pairs)}`);
  if (q.keywords) parts.push(`Palabras clave esperadas: ${JSON.stringify(q.keywords)}`);

  // Review 360 (2026-09-13), §3.3: esta linea no existia, y era la causa
  // localizada del 83,3% de rechazo humano de minijuegos contra 26,2% de las
  // preguntas clasicas (medido sobre lesson_questions en produccion:
  // impostor_cognitivo 0 aprobadas de 7, cuarto_crisis 0 de 6).
  //
  // TODO el contenido de un minijuego vive en game_data: el crisis_scenario y
  // la telemetry_data de cuarto_crisis, las statements de impostor_cognitivo,
  // los items de linea_del_tiempo. Sin serializarlo, el juez leia literalmente
  // `Tipo: cuarto_crisis / Pregunta: "Resuelve la crisis"` y nada mas -- era
  // ciego al 100% del contenido que debia evaluar, asi que no filtraba nada y
  // toda la basura llegaba al profesor para que la rechazara a mano.
  // Las tarjetas se generan como `flash_pairs` y se guardan como `game_data.pairs`: se le muestran al juez con el nombre del formato, o rechaza por «clave equivocada» preguntas correctas (4 de 5 el 2026-12-05).
  const { pairs: flash, ...rest } = (q.game_type ?? q.type) === 'flashcard_rapida' && q.game_data?.pairs ? q.game_data : { pairs: undefined };
  const gameData = flash ? { flash_pairs: flash, ...rest } : q.game_data;
  if (q.game_data) parts.push(`Datos del minijuego (${q.game_type ?? q.type}): ${JSON.stringify(gameData)}`);

  if (q.exp) parts.push(`Explicacion: ${q.exp}`);
  return parts.join('\n');
}

// Resultado de una llamada a Gemini, con la CAUSA del fallo.
//
// Antes callGemini devolvia string|null, y null significaba a la vez "cuota
// agotada", "error de red", "sin API key" y -- aguas abajo -- "respuesta
// ilegible". judgeBatch no podia distinguirlos: ante cualquier null registraba
// "fallo el parseo" y caia al fallback pregunta por pregunta. Con la cuota
// diaria agotada eso es lo peor posible: un lote de 8 pasaba de 1 request
// fallida a hasta 27 (1 lote + 8 individuales, cada una con 3 intentos y
// backoff), todas contra una cuota que ya no iba a responder.
//
// Medido en vivo (2026-09-13) al poblar review_reason de la cola de revision:
// 8 lotes seguidos reportaron "fallo el parseo" -- incluso lotes chicos de
// preguntas clasicas, que no tienen ningun problema de tamaño -- y solo 7 de
// 48 preguntas obtuvieron veredicto. Una sonda directa confirmo HTTP 429 con
// quotaId GenerateRequestsPerDayPerProjectPerModel-FreeTier.
//
// Causas de fallo, distinguidas porque cada una pide una respuesta distinta:
//   quota_daily  cuota diaria agotada -> no reintentar, no hacer fallback
//   rate_limited 429 por minuto que persistio tras los reintentos -> no hacer
//                fallback (las llamadas individuales pegarian contra el mismo
//                limite)
//   server       5xx o error de red que persistio tras los reintentos -> no
//                hacer fallback por el mismo motivo
//   bad_request  4xx propio de ESTA peticion (p.ej. 400 por prompt invalido o
//                demasiado grande) -> el fallback individual SI puede rescatar,
//                porque el prompt de una sola pregunta es mucho mas chico
//   no_key       sin GEMINI_API_KEY
// `status` es el codigo HTTP real cuando lo hubo: sin el, el log solo podia
// decir "error", y en la corrida real del 2026-09-19 cuatro lotes fallaron sin
// que nadie pudiera saber por que.
type GeminiFailure = 'quota_daily' | 'rate_limited' | 'server' | 'bad_request' | 'no_key';
type GeminiCall =
  | { ok: true; text: string; model: string }
  | { ok: false; reason: GeminiFailure; status?: number };

// Un 429 de Gemini puede ser un limite por minuto (reintentar tras esperar SI
// sirve) o la cuota diaria (reintentar NO sirve hasta el reinicio, aunque la
// respuesta traiga un retryDelay de segundos que sugiere lo contrario). El
// quotaId del cuerpo es lo unico que los distingue.
export function isDailyQuotaExhausted(status: number, body: string): boolean {
  return status === 429 && /PerDay/i.test(body);
}

// Cortacircuito: detectada la cuota diaria agotada, las llamadas siguientes
// de este proceso no salen a la red. Expira a los 10 minutos para que un
// servidor de larga vida (next start) vuelva a probar despues del reinicio de
// cuota en vez de quedarse sin juez hasta que alguien lo reinicie; el costo
// acotado es 1 request fallida cada 10 minutos.
const QUOTA_BREAKER_MS = 10 * 60 * 1000;
let dailyQuotaExhaustedAt: number | null = null;

export function resetQuotaBreaker(): void {
  dailyQuotaExhaustedAt = null;
  sharedHealth.reset(); // tambien los cortacircuitos de la pasarela de IA
  resetGeminiHealth(); // y los modelos de Gemini descartados
}

function quotaBreakerOpen(): boolean {
  return dailyQuotaExhaustedAt !== null && Date.now() - dailyQuotaExhaustedAt < QUOTA_BREAKER_MS;
}

// Espera antes del reintento numero `attempt` (0-based).
export function backoffMs(attempt: number): number {
  return 2500 * (attempt + 1) + Math.floor(Math.random() * 500);
}

// Llama a Gemini por geminiGenerate (src/lib/ai/geminiDirect.ts): prueba el modelo del juez y, si no esta disponible (404), sin cuota o
// saturado, los modelos de respaldo, antes de rendirse. Aqui solo se traduce su resultado a las causas que entiende judgeBatch.
async function callGemini(prompt: string, retries: number, models?: string[]): Promise<GeminiCall> {
  if (!process.env.GEMINI_API_KEY) return { ok: false, reason: 'no_key' };
  if (quotaBreakerOpen()) return { ok: false, reason: 'quota_daily' };

  const r = await geminiGenerate({
    role: 'judge',
    parts: [{ text: prompt }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json' },
    thinking: 'default', // el juez conserva el "pensar" por defecto del modelo (no se cambio al introducir el respaldo)
    retries,
    models,
  });
  if (r.ok) return { ok: true, text: r.text, model: r.model };

  switch (r.reason) {
    case 'quota_daily':
      dailyQuotaExhaustedAt = Date.now(); // TODOS los modelos sin cuota: no insistir durante unos minutos
      return { ok: false, reason: 'quota_daily', status: 429 };
    case 'rate_limited':
      return { ok: false, reason: 'rate_limited', status: r.status };
    case 'bad_request':
      return { ok: false, reason: 'bad_request', status: r.status };
    case 'no_key':
    case 'auth':
      return { ok: false, reason: 'no_key', status: r.status };
    default:
      // server, timeout, empty, model_unavailable: ningun modelo de Gemini pudo responder -> el lote pasa al respaldo de otros proveedores.
      return { ok: false, reason: 'server', status: r.status };
  }
}

// Juzga UNA pregunta con UNA llamada a Gemini. Se mantiene exportada para
// reuso puntual, pero el camino principal (judgeQuestionsBatch) ya NO la
// usa por pregunta -- la usa solo como fallback cuando un lote completo
// falla al parsear (ver mas abajo), para no perder ese lote entero por un
// problema de formato en la respuesta.
export async function judgeQuestion(question: any, sourceMaterial: string, retries = 2, scope = ''): Promise<JudgeResult | null> {
  const criterio = judgeCriterion();
  const prompt = `${rubricFor(criterio)}

Responde SOLO con JSON: {"verdict":"pass|fail|review","reason":"una frase corta explicando el motivo"}

${sourceHeader(criterio)}
${(sourceMaterial || '').substring(0, JUDGE_SOURCE_LIMIT)}

${scope}PREGUNTA A EVALUAR:
${questionToText(question)}`;

  const call = await callGemini(prompt, retries);
  if (!call.ok || !call.text) return null;
  const text = call.text;
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[0]);
    if (!['pass', 'fail', 'review'].includes(parsed.verdict)) return null;
    return { verdict: parsed.verdict, reason: String(parsed.reason || '').slice(0, 500) };
  } catch {
    return null;
  }
}

// Cuota gratuita real de gemini-2.5-flash: 20 requests/dia (verificado en
// vivo, HTTP 429 con quotaValue:"20"). Antes, judgeQuestionsBatch hacia UNA
// llamada por pregunta -- con un pool tipico de ~20-30 preguntas por
// modulo, un solo modulo agotaba el dia entero, y un curso de 18 modulos
// (Microeconomia I) necesitaba ~130-270 requests para juzgar el pool
// completo, dejando la enorme mayoria en "human_review" no por veredicto
// sino por rate limit. BATCH_SIZE agrupa varias preguntas en una sola
// llamada: con 8 preguntas por lote, ese mismo pool de 130-270 preguntas
// necesita ~17-34 requests -- factible en 1-2 dias en vez de nunca.
const BATCH_SIZE = 8;
const BATCH_CONCURRENCY = 3;

// Review 360 (2026-09-13): al empezar a serializar game_data (§3.3), una
// pregunta de minijuego pasa de ~370 chars a ~2760 chars en el prompt
// (medido sobre un cuarto_crisis real de produccion). Con lotes de 8 fijos,
// un lote de minijuegos supera los 20k chars de solo preguntas y Gemini
// devuelve un JSON truncado: en la corrida de verificacion, 5 lotes seguidos
// fallaron el parseo y cayeron al fallback individual -- que es justo lo que
// el batching existe para evitar, porque quema la cuota de 20 req/dia a razon
// de una request por pregunta.
//
// Por eso los lotes ahora se arman por PRESUPUESTO DE CARACTERES ademas de
// por conteo: las preguntas clasicas (~400 chars) siguen entrando de a 8 como
// antes, y los minijuegos caen solos a ~3 por lote. El limite no es el
// contexto de entrada de Gemini (que sobra), sino el tamaño de la RESPUESTA
// que puede emitir sin truncarse.
const BATCH_CHAR_BUDGET = 9000;

// Agrupa preguntas en lotes respetando a la vez BATCH_SIZE y
// BATCH_CHAR_BUDGET. Una pregunta que por si sola excede el presupuesto va en
// su propio lote (nunca se descarta). Exportada para poder testear el armado
// sin red.
export function buildBatches(questions: any[], maxSize = BATCH_SIZE, charBudget = BATCH_CHAR_BUDGET): any[][] {
  const batches: any[][] = [];
  let current: any[] = [];
  let currentChars = 0;

  for (const q of questions) {
    const chars = questionToText(q).length;
    const noCabe = current.length > 0 && (current.length >= maxSize || currentChars + chars > charBudget);
    if (noCabe) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(q);
    currentChars += chars;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

function buildBatchPrompt(batch: any[], sourceMaterial: string, scope = ''): string {
  const numbered = batch
    .map((q, i) => `### PREGUNTA ${i + 1}\n${questionToText(q)}`)
    .join('\n\n');
  const criterio = judgeCriterion();
  return `${rubricFor(criterio)}

Vas a evaluar VARIAS preguntas en una sola pasada. Da un veredicto independiente para CADA una -- no dejes que el veredicto de una pregunta influya en el de otra.

Responde SOLO con JSON: {"verdicts":[{"index":1,"verdict":"pass|fail|review","reason":"una frase corta"}, ...]} -- un objeto por cada pregunta, en el mismo orden, con "index" igual al numero de PREGUNTA (1-based). Debe haber EXACTAMENTE ${batch.length} objetos en el array.

${sourceHeader(criterio)}
${(sourceMaterial || '').substring(0, JUDGE_SOURCE_LIMIT)}

${scope}${numbered}`;
}

// Exportada para testear el parseo/reconciliacion de indices de forma
// aislada (sin red) -- es la pieza mas fragil de todo el cambio de
// batching: si el LLM devuelve el array desordenado, con un index fuera
// de rango, o con menos/mas objetos de los pedidos, esta funcion es la
// unica barrera antes de asignarle un veredicto incorrecto a la pregunta
// equivocada.
export function parseBatchResponse(text: string, expectedCount: number): (JudgeResult | null)[] | null {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(parsed.verdicts) || parsed.verdicts.length !== expectedCount) return null;
    const byIndex = new Map<number, JudgeResult>();
    for (const v of parsed.verdicts) {
      if (!['pass', 'fail', 'review'].includes(v?.verdict)) continue;
      byIndex.set(v.index, { verdict: v.verdict, reason: String(v.reason || '').slice(0, 500) });
    }
    // Reconstruye en orden 1..expectedCount; un indice faltante/invalido en
    // la respuesta se traduce en null para esa posicion (no descarta el
    // resto del lote).
    return Array.from({ length: expectedCount }, (_, i) => byIndex.get(i + 1) ?? null);
  } catch {
    return null;
  }
}

// Respaldo del juez: cuando Gemini no puede dar veredicto (cuota diaria agotada,
// limite por minuto, caida o sin llave) el lote se le pasa a OpenRouter, con un modelo
// de otra familia. `bad_request` NO usa el respaldo: es un problema de ESTA peticion y
// el camino individual ya lo maneja. Si el respaldo tampoco responde, el lote queda sin
// veredicto y aguas arriba va a revision humana: NUNCA se aprueba por omision.
async function judgeBatchViaFallback(batch: any[], sourceMaterial: string, why: string, scope: string): Promise<(JudgeResult | null)[] | null> {
  // Gemini ya fallo (es de donde venimos): el respaldo son los DEMAS proveedores configurados.
  if (!chainFor('judge').some((c) => c.provider !== 'gemini')) return null;
  const r = await routeText<(JudgeResult | null)[]>({
    task: 'judge',
    prompt: buildBatchPrompt(batch, sourceMaterial, scope),
    maxTokens: 3000,
    json: true,
    exclude: ['gemini'],
    validate: (text) => {
      const parsed = parseBatchResponse(text, batch.length);
      return parsed ? { value: parsed, quality: 1 } : null;
    },
  });
  if (!r.ok) {
    console.warn(`[JUDGE_FALLBACK] el respaldo tampoco pudo juzgar el lote de ${batch.length} (${r.reason}): ${describeAttempts(r.attempts)}`);
    return null;
  }
  console.log(`[JUDGE_FALLBACK] lote de ${batch.length} juzgado por ${r.provider}/${r.model} (Gemini: ${why})`);
  return r.value;
}

// Juzga un lote (BATCH_SIZE preguntas) con UNA sola llamada a Gemini. El
// fallback pregunta por pregunta solo tiene sentido cuando puede rescatar algo:
//   - la respuesta llego pero es ilegible (formato, conteo que no coincide);
//   - Gemini rechazo ESTA peticion con un 4xx (p.ej. prompt demasiado grande),
//     que un prompt de una sola pregunta puede evitar.
// Con cuota agotada, 429 por minuto persistente, 5xx persistente o sin API key,
// evaluar de a una solo multiplica llamadas destinadas a fallar contra lo mismo
// que acaba de fallar: esas preguntas quedan sin veredicto y aguas arriba van a
// human_review, nunca a approved (ver judgeModuleQuestionPool).
async function judgeBatch(batch: any[], sourceMaterial: string, scope: string): Promise<(JudgeResult | null)[]> {
  const call = await callGemini(buildBatchPrompt(batch, sourceMaterial, scope), 2);
  const n = batch.length;

  if (call.ok) {
    const parsed = parseBatchResponse(call.text, n);
    if (parsed) {
      parsed.forEach((v) => v && servedBy.set(v, call.model));
      return parsed;
    }
    console.warn(`[judgeBatch] lote de ${n}: respuesta ilegible, cayendo a evaluacion individual (fallback)`);
    return Promise.all(batch.map((q) => judgeQuestion(q, sourceMaterial, 2, scope)));
  }

  const http = call.status ? ` (HTTP ${call.status})` : '';
  switch (call.reason) {
    case 'bad_request':
      console.warn(`[judgeBatch] lote de ${n}: Gemini rechazo la peticion${http}, cayendo a evaluacion individual (fallback)`);
      return Promise.all(batch.map((q) => judgeQuestion(q, sourceMaterial, 2, scope)));
    case 'quota_daily':
      console.warn(`[judgeBatch] cuota diaria de Gemini agotada: lote de ${n} pasa al respaldo`);
      return (await judgeBatchViaFallback(batch, sourceMaterial, 'cuota diaria', scope)) ?? batch.map(() => null);
    case 'rate_limited':
      console.warn(`[judgeBatch] lote de ${n}: limite por minuto persistente${http}; pasa al respaldo`);
      return (await judgeBatchViaFallback(batch, sourceMaterial, 'limite por minuto', scope)) ?? batch.map(() => null);
    case 'server':
      console.warn(`[judgeBatch] lote de ${n}: error del servicio o de red${http} tras reintentos; pasa al respaldo`);
      return (await judgeBatchViaFallback(batch, sourceMaterial, 'caida', scope)) ?? batch.map(() => null);
    case 'no_key':
      return (await judgeBatchViaFallback(batch, sourceMaterial, 'sin llave', scope)) ?? batch.map(() => null);
  }
}

// SEGUNDA OPINION. Un veredicto "pass" aprueba la pregunta al instante (llega al estudiante), y un solo modelo puede dejar pasar un error sutil
// (medido el 2026-10-27: de 9 preguntas que el juez aprobo, ~3 eran discutibles). Por eso, las que PASAN las revisa un segundo juez de OTRA
// familia (los proveedores que no son Gemini de la cadena "judge"): si coincide, se aprueba; si no coincide, o no hay segunda opinion, va a
// REVISION HUMANA (nunca se aprueba sin ella). Solo se gasta en las que pasan. Se apaga con JUDGE_CONSENSUS=0, y se omite si no hay ningun
// proveedor distinto de Gemini configurado (no hay con quien contrastar).
export const consensusEnabled = (env: Record<string, string | undefined> = process.env): boolean => env.JUDGE_CONSENSUS?.trim() !== '0';

// RESPALDO de la segunda opinion (decision del dueño, 2026-12-05): los proveedores gratuitos de otra familia se agotan por minuto y todo el lote acababa en revision humana (29 de 42 preguntas en la
// prueba del 2026-12-04). Si ninguno responde, opina OTRO modelo de Gemini, distinto del que juzgo primero. Es menos independiente (misma familia): se apaga con JUDGE_SECOND_GEMINI=0.
const SECOND_GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const servedBy = new WeakMap<JudgeResult, string>(); // que modelo de Gemini dio cada veredicto del primer juez

async function secondOpinionGemini(prompt: string, count: number, firstModels: Set<string>): Promise<{ value: (JudgeResult | null)[]; model: string } | null> {
  if (process.env.JUDGE_SECOND_GEMINI?.trim() === '0') return null;
  const models = SECOND_GEMINI_MODELS.filter((m) => !firstModels.has(m));
  if (models.length === 0) return null;
  const call = await callGemini(prompt, 2, models);
  if (!call.ok || firstModels.has(call.model)) return null;
  const parsed = parseBatchResponse(call.text, count);
  return parsed ? { value: parsed, model: call.model } : null;
}

export async function applyConsensus(batch: any[], verdicts: (JudgeResult | null)[], sourceMaterial: string, scope = ''): Promise<(JudgeResult | null)[]> {
  const passIdx = verdicts.map((v, i) => (v?.verdict === 'pass' ? i : -1)).filter((i) => i >= 0);
  if (passIdx.length === 0) return verdicts;
  if (!chainFor('judge').some((c) => c.provider !== 'gemini')) return verdicts; // sin segundo juez disponible: no hay con quien contrastar

  const subset = passIdx.map((i) => batch[i]);
  const r = await routeText<(JudgeResult | null)[]>({
    task: 'judge',
    prompt: buildBatchPrompt(subset, sourceMaterial, scope),
    maxTokens: 3000,
    json: true,
    exclude: ['gemini'],
    validate: (text) => {
      const parsed = parseBatchResponse(text, subset.length);
      return parsed ? { value: parsed, quality: 1 } : null;
    },
  });
  let opinion: { value: (JudgeResult | null)[]; model: string } | null = r.ok ? { value: r.value, model: r.model } : null;
  if (!r.ok) {
    const firstModels = new Set(passIdx.map((i) => servedBy.get(verdicts[i]!)).filter((m): m is string => !!m));
    opinion = await secondOpinionGemini(buildBatchPrompt(subset, sourceMaterial, scope), subset.length, firstModels);
    console.warn(`[JUDGE_CONSENSUS] los otros proveedores no respondieron (${r.reason}): ${opinion ? `opina ${opinion.model}` : `${subset.length} pregunta(s) van a revision humana`}. Intentos: ${describeAttempts(r.attempts)}`);
  }

  const out = [...verdicts];
  passIdx.forEach((batchIdx, k) => {
    const second = opinion ? opinion.value[k] : null;
    if (second?.verdict === 'pass') return; // coinciden: se mantiene el pass
    out[batchIdx] = {
      verdict: 'review',
      reason: second
        ? `Segundo juez (${opinion?.model ?? '?'}) no coincide (${second.verdict}): ${second.reason}`.slice(0, 500)
        : 'No se pudo obtener una segunda opinion: un humano debe confirmar esta pregunta.',
    };
  });
  return out;
}

export async function judgeQuestionsBatch(
  questions: any[],
  sourceMaterial: string,
  moduleScope?: ModuleScope | null
): Promise<Map<string, JudgeResult | null>> {
  const results = new Map<string, JudgeResult | null>();
  if (questions.length === 0) return results;

  const batches = buildBatches(questions);
  const scope = judgeScopeBlock(moduleScope);

  let idx = 0;
  async function worker() {
    while (idx < batches.length) {
      const i = idx++;
      const batch = batches[i];
      const first = await judgeBatch(batch, sourceMaterial, scope);
      const verdicts = consensusEnabled() ? await applyConsensus(batch, first, sourceMaterial, scope) : first;
      batch.forEach((q, j) => results.set(q.id, verdicts[j] ?? null));
    }
  }
  await Promise.all(Array.from({ length: Math.min(BATCH_CONCURRENCY, batches.length) }, worker));
  return results;
}
