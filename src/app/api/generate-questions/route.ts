import { loadStyleAndMemoryBlock } from '@/lib/aiLearning/classMemory';
import { evidenceColumns, gateEvidence, stripEvidence, withEvidenceBlock } from '@/lib/aiLearning/evidenceGate';
import { doctrineEnabled } from '@/lib/aiLearning/doctrine';
import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { createAdminSupabase, hasServiceRoleKey } from '@/lib/supabase/admin';
import { logGeneration, type Served } from '@/lib/ai/creation';
import { isValidQuestion } from '@/lib/lesson/validateQuestion';
import {
  getRagContext,
  normalizeGeneratedQuestion,
  callCohere,
  hasGenerationProvider,
  RAG_CONTEXT_CHAR_LIMIT,
  ANTI_HALLUCINATION_BLOCK,
  hasEnoughMaterial,
} from '@/lib/questions/cohereGeneration';
import {
  resolveConfig,
  resolveMinigames,
  allowedTypeSet,
  enforceAllowedTypes,
  buildGenerationPrompt,
  remediationPreamble,
  type AiConfigRow,
  type ResolvedConfig,
} from '@/lib/questions/generationConfig';
import { getOrCreateModuleConcepts, conceptTaxonomyPromptBlock } from '@/lib/questions/conceptTaxonomy';
import { withGenerationLock } from '@/lib/questions/generationLock';
import { servableQuestions, drawQuestions } from '@/lib/questions/poolServing';
import { runInBackground } from '@/lib/server/background';
import { judgeForServing, verdictPatch, AWAITING_REVIEW_MESSAGE } from '@/lib/questions/judgeForServing';
import { judgeQuestionsBatch } from '@/lib/questions/judge';
import { generatorScopeBlock, loadModuleScope } from '@/lib/questions/moduleScope';
import { loadClassroomCalibration } from '@/lib/aiLearning/calibrationLoader';
import { bankReferences, dropRepeated, repeatedSummary } from '@/lib/questions/repeated';
import { askedElsewhereBlock, dropRepeatedAcrossModules, loadSiblingQuestions } from '@/lib/questions/classroomBank';
import { startLessonAttempt } from '@/lib/grading/lessonAttempt';
import { checkLessonAccess } from '@/lib/blueprint/lessonAccess';
import { questionBank } from '@/lib/grading/bankAccess';
import { markLessonInProgress } from '@/lib/grading/progressStart';
import { gateGenerated, logGateResult } from '@/lib/jev/runtimeGate';

// Una generacion con Cohere tarda de 37 a 67 s (medido el 2026-09-19 con un prompt de
// ~28.000 caracteres; la de 67 s incluia un reintento interno), y hasta ~110 s si
// reintenta 3 veces. El proyecto tiene Fluid compute (default y maximo de 300 s en
// Hobby). Declararlo explicito evita que alguien lo baje sin darse cuenta: con 60 se
// cortarian justo las generaciones lentas, dejando al estudiante con un fallo y el
// bloqueo tomado hasta que caduque.
export const maxDuration = 300;

const MIN_CACHE_SIZE = 5; // debajo de esto, todavia se sirve del cache si alcanza
const SERVE_COUNT = 5; // preguntas que ve el estudiante por leccion
const GENERATE_COUNT = 10; // preguntas generadas por llamada a Cohere (puebla el cache mas rapido)

// Genera 4 preguntas cortas (multiple_choice/true_false, sin minijuegos) enfocadas
// SOLO en los concept_tag debiles que paso el cliente. Se usa para el repaso dirigido
// (Sesion E.1): nunca se cachea ni se guarda en lesson_questions (es efimero, se
// descarta despues de usarse una vez), asi que siempre llama a Cohere directo.
async function generateRemediationQuestions(
  supabase: any,
  moduleId: string,
  moduleTitle: string,
  weakConcepts: string[],
  config: ResolvedConfig,
  calibration: Awaited<ReturnType<typeof loadClassroomCalibration>> | null
): Promise<any[]> {
  if (!hasGenerationProvider()) return [];

  const context = await getRagContext(supabase, moduleId);

  const prompt = `Eres un profesor de apoyo haciendo un repaso corto y alentador con un estudiante.

TEMA DEL MODULO: ${moduleTitle}
${remediationPreamble(config)}CONTENIDO DEL MATERIAL:
${(context || '').substring(0, RAG_CONTEXT_CHAR_LIMIT)}

El estudiante tuvo dificultad especificamente con estos conceptos: ${weakConcepts.join(', ')}.

Genera EXACTAMENTE 4 preguntas de repaso, SOLO sobre esos conceptos (nada mas del tema general).
Usa un lenguaje de apoyo, preguntas mas simples y directas que refuercen comprension (no que confundan mas).
Distribucion: 2 preguntas "multiple_choice" y 2 preguntas "true_false".

Formato JSON por pregunta:
- multiple_choice: {"type":"multiple_choice","q":"pregunta","opts":["A. op1","B. op2","C. op3","D. op4"],"ok":0,"exp":"explicacion de apoyo","concept_tag":"uno de los conceptos de arriba, exacto"}
- true_false: {"type":"true_false","q":"afirmacion","ok":true,"exp":"explicacion de apoyo","concept_tag":"uno de los conceptos de arriba, exacto"}

${ANTI_HALLUCINATION_BLOCK}

Responde SOLO con JSON valido:
{"questions":[...4 preguntas aqui...]}`;

  const served: Served[] = [];
  const questions = (await callCohere(prompt, 4, { onServed: (s) => served.push(s) })) ?? [];
  if (hasServiceRoleKey()) await logGeneration(createAdminSupabase(), { task: 'lesson_questions', moduleId }, served);
  const numbered = questions.map((q: any, i: number) => ({ ...q, id: `repaso-${i}` }));
  const verdicts = await judgeQuestionsBatch(numbered, context || '');
  return questions.filter((_: any, i: number) => {
    const v = verdicts.get(`repaso-${i}`);
    return !!v && verdictPatch(v, calibration, new Date().toISOString()).review_status === 'approved';
  });
}

// getUser de Supabase hace un viaje de red cada vez: se memoiza por peticion.
function memoizeGetUser(client: { auth: { getUser: () => PromiseLike<any> } }) {
  let p: PromiseLike<any> | null = null;
  return () => (p ??= client.auth.getUser());
}

export async function POST(req: NextRequest) {
  // Declarados fuera del try para poder usarlos en el manejo de errores.
  let moduleId: string | undefined;
  let supabase: Awaited<ReturnType<typeof createServerSupabase>> | null = null;
  try {
    const body = await req.json();
    moduleId = body.moduleId;
    const { context: clientContext, moduleTitle, aiConfig, remediationConcepts } = body;

    if (moduleId) supabase = await createServerSupabase();

    // La configuracion de IA se lee AQUI, en el servidor, a partir del moduleId.
    // Antes la leia el navegador del estudiante y la mandaba en el cuerpo de la
    // peticion: (a) cualquiera podia inyectar instrucciones propias en el prompt;
    // (b) si esa lectura fallaba o el estudiante no tenia acceso, la configuracion
    // se ignoraba EN SILENCIO y se generaba con valores por defecto; (c) era un
    // segundo camino de lectura que podia divergir del de regeneratePool.
    // El cuerpo solo se usa cuando no hay moduleId (peticion sin modulo real).
    let dbConfig: AiConfigRow | null = null;
    let moduleChosen: string[] | null = null;
    // El usuario PUEDE ver el modulo (RLS de content_modules: un estudiante ve los de SUS clases, un profesor los suyos). Es lo que autoriza leer y escribir el banco de preguntas con
    // la llave de servicio mas abajo: el banco ya no se abre a los estudiantes con la llave publica (migracion 086).
    let moduleVisible = false;
    let playbookBlock = '';
    let classroomOfModule: string | null = null;
    let authedClient: { auth: { getUser: () => PromiseLike<any> } } = supabase as any;
    if (moduleId && supabase) {
      const { data: modRow } = await supabase
        .from('content_modules')
        .select('classroom_id, minigame_types')
        .eq('id', moduleId)
        .single();
      moduleVisible = !!modRow;
      moduleChosen = modRow?.minigame_types ?? null;
      if (modRow?.classroom_id) {
        const classroomId: string = modRow.classroom_id;
        classroomOfModule = classroomId;
        // Una sola consulta a Auth por peticion: antes se llamaba tres veces (aqui y dentro de startLessonAttempt y markLessonInProgress), cada una un viaje de red.
        const getUserOnce = memoizeGetUser(supabase);
        authedClient = { auth: { getUser: getUserOnce } };
        // La configuracion de la clase y la puerta del 100 % (matricula, plan, prerrequisitos) son independientes entre si: se leen a la vez. La puerta se aplica ANTES de usar nada de lo leido.
        const gatePromise = (async () => {
          const {
            data: { user: lessonUser },
          } = await getUserOnce();
          if (!lessonUser) return null;
          // 100 % para avanzar (decision 2B): si el plan publicado de la clase ordena este modulo despues de uno que el estudiante aun no domina, no se sirve la leccion. Va ANTES del repaso, del
          // cache y de la generacion: no se gasta nada en una leccion que no puede abrir. Solo bloquea a un estudiante matriculado y nunca por una falla al leer (ver lessonAccess).
          return checkLessonAccess({ db: supabase, admin: hasServiceRoleKey() ? createAdminSupabase() : null, userId: lessonUser.id, classroomId, moduleId });
        })();
        const [{ data: cfg, error: cfgError }, gate, pb] = await Promise.all([
          supabase.from('classroom_ai_config').select('*').eq('classroom_id', classroomId).maybeSingle(),
          gatePromise,
          // Reglas de estilo activas de la clase (fase 3 de «IA que aprende»); si no hay llave de servicio o falla, '' y todo sigue igual.
          loadStyleAndMemoryBlock(hasServiceRoleKey() ? createAdminSupabase() : null, classroomId, moduleId),
        ]);
        playbookBlock = pb;
        // Un fallo aqui NO debe pasar callado: la clase generaria con valores por defecto.
        if (cfgError) console.error('[GENERATE_CONFIG_READ_FAILED]', { moduleId, error: cfgError.message });
        dbConfig = cfg ?? null;
        if (gate && !gate.allowed) return NextResponse.json({ error: gate.message, code: 'locked' }, { status: 403 });
      }
    }
    const config = resolveConfig(moduleId ? dbConfig : aiConfig);

    // Control de calibracion del juez (solo cuando hace falta juzgar); sin llave de servicio o ante un fallo, null.
    const calibrationFor = async () => {
      if (!classroomOfModule || !hasServiceRoleKey()) return null;
      try {
        return await loadClassroomCalibration(createAdminSupabase() as any, classroomOfModule);
      } catch {
        return null;
      }
    };

    // 0. Modo repaso dirigido (Sesion E.1): atajo completo, nunca toca el cache normal.
    if (remediationConcepts?.length > 0 && moduleId && supabase) {
      const questions = await generateRemediationQuestions(supabase, moduleId, moduleTitle, remediationConcepts, config, await calibrationFor());
      return NextResponse.json({ questions, cached: false });
    }

    // 1. Intentar servir del cache (rapido, sin llamar a Cohere).
    // Con alguna aprobada, el estudiante NO espera a la IA: se le sirve ya y lo demas corre en segundo plano.
    let alreadyApproved: any[] = [];
    // Sirve lo aprobado; si no hay nada, lo dice (no se finge contenido ni se muestra algo sin revisar).
    async function serveReady(ready: any[]): Promise<NextResponse> {
      if (ready.length === 0) return NextResponse.json({ error: AWAITING_REVIEW_MESSAGE, code: 'awaiting_review' }, { status: 409 });
      const picked = drawQuestions(ready, SERVE_COUNT);
      // Con calificacion en el servidor las preguntas clasicas salen SIN claves y con un intento abierto.
      // Intento y progreso son escrituras independientes: se hacen a la vez.
      const [served] = await Promise.all([startLessonAttempt(authedClient, moduleId!, picked), markLessonInProgress(authedClient, moduleId!)]);
      return NextResponse.json({ ...served, cached: true });
    }

    // Lo que el modulo ya tiene guardado: si hay que generar, lo nuevo no debe repetirlo.
    let bankRows: any[] = [];
    if (moduleId && supabase) {
      // Solo si el usuario ve el modulo se lee el banco con la llave de servicio; si no, con su propio cliente (la RLS no le devuelve nada).
      const bank = moduleVisible ? questionBank(supabase) : supabase;
      const { data: cached } = await bank
        .from('lesson_questions')
        .select('*')
        .eq('module_id', moduleId);
      bankRows = cached ?? [];

      // El estudiante sortea entre las APROBADAS, activas y de reserva. Un cambio de configuracion (p.ej. apagar un
      // minijuego) debe tener efecto sobre lo YA generado, asi que tambien se filtra
      // por los tipos que la clase permite hoy. Ver src/lib/questions/poolServing.ts.
      const validCached = servableQuestions(cached || [], allowedTypeSet(config));

      if (validCached.length >= MIN_CACHE_SIZE) return serveReady(validCached);

      // Menos de las necesarias. Si no hay nada que juzgar y hay preguntas esperando al profesor, se sirve lo aprobado sin gastar IA.
      const unjudged = bankRows.some((r) => r.review_status === 'pending');
      const waitingTeacher = bankRows.some((r) => r.review_status === 'human_review');
      if (!unjudged && waitingTeacher) return serveReady(validCached);
      alreadyApproved = validCached;
    }

    // 2. Generacion bajo el bloqueo anti-stampede: solo una por modulo a la vez
    // (Protocolo 7.7.3). Si otra peticion ya esta generando, 202 y el cliente espera
    // y reintenta (la pagina del estudiante lo maneja). El bloqueo solo lo libera
    // quien lo tomo, y caduca: ver src/lib/questions/generationLock.ts.
    const background = alreadyApproved.length > 0;
    // En segundo plano nadie espera respuesta: no se abre un intento ni se marca progreso por segunda vez.
    const respond = (rows: any[]) => (background ? Promise.resolve(NextResponse.json({ ok: true })) : serveReady(rows));
    const work = () => withGenerationLock(supabase, moduleId, async () => {
    const ready = () => servableQuestions(bankRows, allowedTypeSet(config));
    const bankWriter = moduleId && supabase ? (moduleVisible ? questionBank(supabase) : supabase) : null;
    // El tema del modulo, para el generador y el juez; se lee una sola vez y solo si hace falta.
    let scopePromise: ReturnType<typeof loadModuleScope> | null = null;
    const moduleScope = () => (scopePromise ??= moduleId && supabase ? loadModuleScope(supabase, moduleId) : Promise.resolve(null));
    // Juzga y guarda; el contexto es el mismo material con el que se genera.
    const judgeRows = async (rows: any[], material: string) => {
      if (!bankWriter || !rows.some((r) => r.review_status === 'pending')) return rows;
      return judgeForServing(rows, {
        judge: async (pending) => judgeQuestionsBatch(pending, material, await moduleScope()),
        calibration: await calibrationFor(),
        save: async (id, patch) => {
          const { data, error } = await bankWriter.from('lesson_questions').update(patch).eq('id', id).select('id');
          return !error && (data?.length ?? 0) > 0;
        },
      });
    };
    // Si no se puede generar pero ya hay aprobadas, se sirven esas en vez de fallar.
    const failOr = async (response: NextResponse) => (moduleId && supabase && ready().length > 0 ? respond(ready()) : response);

    // Lo atrasado primero: si con eso alcanza, no se genera nada.
    if (moduleId && supabase && bankRows.some((r) => r.review_status === 'pending')) {
      bankRows = await judgeRows(bankRows, await getRagContext(supabase, moduleId));
      // Mientras algo espere (al juez o al profesor) no se generan mas.
      if (ready().length >= SERVE_COUNT || bankRows.some((r) => r.review_status === 'pending' || r.review_status === 'human_review')) return respond(ready());
    }

    // 3. Cache insuficiente (o sin moduleId): generar con Cohere.
    if (!hasGenerationProvider()) {
      return failOr(NextResponse.json({ error: 'No API key' }, { status: 500 }));
    }

    // Contexto: RAG real cuando hay moduleId (busca en TODA la clase, no solo un material);
    // si no hay moduleId (fallback sin modulo real) se usa el context que mando el cliente.
    let context = clientContext || '';
    if (moduleId && supabase) {
      const ragContext = await getRagContext(supabase, moduleId);
      if (ragContext) context = ragContext;
      // Sin material suficiente no se genera (criterio del profesor: todo debe salir explicitamente del material).
      if (!hasEnoughMaterial(context)) return failOr(NextResponse.json({ error: 'Este módulo no tiene material suficiente para generar preguntas.', code: 'no_material' }, { status: 422 }));
    }

    // Fase 1.2: taxonomia cerrada de conceptos (Protocolo 7.6). Se genera
    // una sola vez por modulo (primera llamada la crea, el resto la
    // reutiliza) y se inyecta en el prompt para que todas las preguntas del
    // modulo converjan a los mismos concept_tag.
    const closedConcepts = moduleId && supabase
      ? await getOrCreateModuleConcepts(supabase, moduleId, moduleTitle)
      : [];

    // Los tipos base y los minijuegos salen de la configuracion de la clase; el
    // prompt lo construye el mismo codigo que usa regeneratePool
    // (src/lib/questions/generationConfig.ts), asi que no pueden divergir.
    const TOTAL_QUESTIONS = moduleId ? GENERATE_COUNT : SERVE_COUNT;
    const minigameTypes = moduleId ? resolveMinigames({ classAllowed: config.allowedMinigames, moduleChosen }) : [];
    // Lo que ya preguntan los OTROS modulos de la clase (se lee con el mismo permiso con el que se escribe el banco).
    const sibling = moduleId && supabase && bankWriter ? await loadSiblingQuestions(supabase, bankWriter, classroomOfModule, moduleId) : [];
    const built = buildGenerationPrompt({
      config,
      moduleTitle,
      scopeBlock: generatorScopeBlock(await moduleScope()),
      context,
      classicCount: TOTAL_QUESTIONS,
      minigames: minigameTypes,
      conceptBlock: conceptTaxonomyPromptBlock(closedConcepts),
      playbookBlock: withEvidenceBlock(playbookBlock) + askedElsewhereBlock(sibling),
      useDoctrine: doctrineEnabled(),
    });

    const served: Served[] = [];
    const questions = await callCohere(built.prompt, built.total, { onServed: (s) => served.push(s) });
    if (moduleId && hasServiceRoleKey()) await logGeneration(createAdminSupabase(), { task: 'lesson_questions', classroomId: classroomOfModule, moduleId }, served);
    if (!questions) return failOr(NextResponse.json({ error: 'Cohere generation failed' }, { status: 500 }));
    // Normaliza cada minijuego a la misma forma anidada (game_type/game_data) que usan
    // las filas servidas desde cache, para que el cliente no tenga que manejar N shapes.
    const generated: any[] = questions.map(normalizeGeneratedQuestion);

    // Defensa en profundidad: el modelo puede ignorar "TIPOS PERMITIDOS". Lo que
    // la configuracion no pidio no llega al estudiante ni se guarda.
    const { kept: onConfig, dropped: offConfig } = enforceAllowedTypes(generated, new Set(built.requestedTypes));
    if (offConfig.length > 0) {
      console.warn('[GENERATION_OFF_CONFIG]', { moduleId, descartadas: offConfig.map((q: any) => q.type) });
    }

    // Sesion I, Fix 1: descartar preguntas/minijuegos con datos incompletos
    // ANTES de guardarlos en cache o servirlos — nunca deben llegar al
    // estudiante en blanco o rotos. isValidQuestion es la misma validacion
    // que usa lesson/[id]/page.tsx para el fallback de "saltar pregunta".
    const structurallyValid = onConfig.filter((q) => {
      const check = isValidQuestion(q);
      if (!check.valid) {
        console.warn('[GENERATION_VALIDATION_FAILED]', { type: q.type, error: check.error });
      }
      return check.valid;
    });

    // JEV-2: ademas de la forma, el ejercicio tiene que poder CALIFICARSE: se simula la jugada perfecta con los calificadores del servidor (src/lib/jev). Si no sale 100 %,
    // o hay otra opcion que tambien puntua, se descarta aqui y nunca llega a la base ni a un estudiante.
    // Evidencia obligatoria (EVIDENCE_REQUIRED=on; apagada por defecto): solo pasan las clasicas con cita literal del material que recibio el generador.
    const evGate = gateEvidence(structurallyValid, context);
    if (evGate.dropped > 0) console.warn('[EVIDENCE_GATE]', { moduleId, sinEvidencia: evGate.droppedNoEvidence, citaNoLiteral: evGate.droppedNotLiteral });
    const gate = gateGenerated(evGate.kept);
    logGateResult('GENERATE', { moduleId }, gate);
    // Sin repetidas: ni entre las de esta tanda ni contra el banco del modulo (src/lib/questions/repeated.ts).
    const unique = dropRepeated(gate.kept, bankReferences(bankRows, allowedTypeSet(config)));
    if (unique.dropped.length > 0) console.warn('[REPEATED_QUESTIONS]', { moduleId, ...repeatedSummary(unique.dropped) });
    const own = dropRepeatedAcrossModules(unique.kept, sibling, ready().length);
    if (own.dropped.length > 0) console.warn('[REPEATED_ACROSS_MODULES]', { moduleId, descartadas: own.dropped.length });
    const validGenerated = own.kept;

    // Sin modulo real no hay banco ni a quien mostrar una leccion con progreso: respuesta efimera, como antes.
    if (!moduleId || !supabase || !bankWriter) return NextResponse.json({ questions: validGenerated.map(stripEvidence), cached: false });

    // 3. Guardar lo generado (queda «pending»), juzgarlo y servir SOLO lo aprobado.
    // La evidencia contiene la respuesta: se guarda en la base pero NUNCA se sirve al estudiante.
    if (validGenerated.length > 0) {
      const targetModuleId: string = moduleId;
      const rows = validGenerated.map((q) => ({
        module_id: targetModuleId,
        type: q.type,
        q: q.q,
        opts: q.opts ?? null,
        ok: q.ok ?? null,
        answers: q.answers ?? null,
        pairs: q.pairs ?? null,
        keywords: q.keywords ?? null,
        exp: q.exp ?? null,
        concept_tag: q.concept_tag ?? null,
        game_type: q.game_type ?? null,
        game_data: q.game_data ?? null,
        ...evidenceColumns(q),
      }));
      const { data: inserted } = await bankWriter.from('lesson_questions').insert(rows).select('*');
      bankRows = [...bankRows, ...(await judgeRows(inserted ?? [], context))];
    }
    return respond(ready());
    });

    if (background) {
      runInBackground(work().catch((e) => console.error('[GENERATION_BACKGROUND]', String(e))));
      return serveReady(alreadyApproved);
    }
    const outcome = await work();

    if (outcome.status === 'forbidden') {
      // Quien llama no es el profesor de este modulo ni un estudiante inscrito: no se
      // gasta una generacion (cuesta dinero y cuota) para alguien sin acceso.
      return NextResponse.json({ error: 'Sin acceso a este modulo' }, { status: 403 });
    }
    if (outcome.status === 'busy') {
      console.log(`[generate-questions] modulo ${moduleId} ya se esta generando, respondiendo 202`);
      return NextResponse.json(
        { cached: false, message: 'Generación en curso, reintenta en algunos segundos' },
        { status: 202 }
      );
    }
    return outcome.value;
  } catch (e) {
    console.error('Error:', String(e));
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
