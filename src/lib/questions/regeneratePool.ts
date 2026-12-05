// Mejora Estructural 2: logica compartida para (re)generar el pool completo
// (activo + backup) de un modulo configurado por el profesor. La usan tanto
// /api/regenerate-module-questions (llamada desde fetch del cliente) como el
// server action regenerateModulePool (botón en la UI de objetivos), para no
// duplicar el prompt ni la logica de guardado en dos lugares.
//
// El prompt y la interpretacion de la configuracion de IA de la clase viven en
// src/lib/questions/generationConfig.ts, compartidos con /api/generate-questions:
// antes cada camino tenia su propia copia del prompt y ya habian divergido.

import { isValidQuestion } from '@/lib/lesson/validateQuestion';
import { logGeneration, type Served } from '@/lib/ai/creation';
import { createAdminSupabase, hasServiceRoleKey } from '@/lib/supabase/admin';
import { getRagContext, normalizeGeneratedQuestion, callCohere, hasGenerationProvider, hasEnoughMaterial } from '@/lib/questions/cohereGeneration';
import { getOrCreateModuleConcepts, conceptTaxonomyPromptBlock } from '@/lib/questions/conceptTaxonomy';
import { resolveQuestionCount, countServable, planFill } from '@/lib/questions/poolPlan';
import { resolveConfig, resolveMinigames, enforceAllowedTypes, buildGenerationPrompt, allowedTypeSet } from '@/lib/questions/generationConfig';
import { bankReferences, dropRepeated, repeatedSummary } from '@/lib/questions/repeated';
import { askedElsewhereBlock, dropRepeatedAcrossModules, loadSiblingQuestions } from '@/lib/questions/classroomBank';
import { loadStyleAndMemoryBlock } from '@/lib/aiLearning/classMemory';
import { generatorScopeBlock, loadModuleScope } from '@/lib/questions/moduleScope';
import { evidenceColumns, gateEvidence, withEvidenceBlock } from '@/lib/aiLearning/evidenceGate';
import { doctrineEnabled } from '@/lib/aiLearning/doctrine';
import { gateGenerated, logGateResult } from '@/lib/jev/runtimeGate';

export interface RegeneratePoolResult {
  ok: boolean;
  active?: number;
  backup?: number;
  error?: string;
  // Modo 'fill': el modulo ya tenia el pool completo y no se llamo a la IA.
  skipped?: boolean;
}

// 'replace': borra el pool del modulo y genera uno nuevo completo (el boton
//            "Regenerar" de un modulo).
// 'fill':    NO borra nada; genera solo lo que le falta al pool para estar completo
//            (activas + reserva). Es lo que usa "Generar lo que falta": puede correr
//            sobre modulos ya revisados sin destruir el trabajo del profesor.
export type PoolMode = 'replace' | 'fill';

export async function regenerateModulePool(
  supabase: any,
  moduleId: string,
  opts: { mode?: PoolMode } = {}
): Promise<RegeneratePoolResult> {
  const mode: PoolMode = opts.mode ?? 'replace';
  const { data: moduleRow, error: moduleError } = await supabase
    .from('content_modules')
    .select('id, classroom_id, title, description, minigame_types, configured_question_count')
    .eq('id', moduleId)
    .single();

  // RLS de content_modules ya restringe esto al profesor dueno del modulo, asi
  // que un moduleRow nulo aqui significa que no existe o no le pertenece al
  // usuario autenticado en este supabase client.
  if (moduleError || !moduleRow) {
    return { ok: false, error: 'Modulo no encontrado' };
  }

  const { data: aiConfig, error: configError } = await supabase
    .from('classroom_ai_config')
    .select('*')
    .eq('classroom_id', moduleRow.classroom_id)
    .maybeSingle();

  // Un fallo de lectura NO debe pasar callado: la clase se regeneraria con los
  // valores por defecto sin que nadie lo note.
  if (configError) console.error('[REGENERATE_CONFIG_READ_FAILED]', { moduleId, error: configError.message });

  if (!hasGenerationProvider()) return { ok: false, error: 'No API key' };

  const config = resolveConfig(aiConfig);

  const questionCount = resolveQuestionCount(moduleRow.configured_question_count);

  // Cuantas preguntas hay que generar de cada tanda. En 'replace' el pool completo;
  // en 'fill' solo lo que falta respecto de lo que ya sirve.
  let activeCount = questionCount;
  let backupCount = questionCount; // reserva = 100% extra, per Mejora Estructural 2
  let existingBackup = 0;
  let existingServable = 0;
  // Lo que lo nuevo no debe repetir. En 'replace' el banco se borra, asi que solo se compara dentro de la tanda.
  let bankRows: any[] = [];
  if (mode === 'fill') {
    const { data: existing, error: existingError } = await supabase
      .from('lesson_questions')
      .select('is_backup, review_status, type, q, opts, ok, answers, keywords, pairs, evidence')
      .eq('module_id', moduleId);
    if (existingError) return { ok: false, error: existingError.message };
    bankRows = existing ?? [];
    const have = countServable(existing ?? []);
    const plan = planFill(questionCount, have);
    if (plan.complete) return { ok: true, active: 0, backup: 0, skipped: true };
    activeCount = plan.needActive;
    backupCount = plan.needBackup;
    existingBackup = have.backup;
    existingServable = have.active + have.backup;
  }

  const context = await getRagContext(supabase, moduleId);
  // Sin material suficiente no se genera: las preguntas saldrian del conocimiento del modelo y no del material (criterio del profesor).
  if (!hasEnoughMaterial(context)) return { ok: false, error: 'Este módulo no tiene material suficiente para generar preguntas: sube o vincula material antes.' };

  // Fase 1.2: taxonomia cerrada de conceptos (Protocolo 7.6) -- ver
  // src/lib/questions/conceptTaxonomy.ts. regeneratePool es el flujo del
  // profesor (boton "Regenerar pool" en /teacher/classrooms/[id]/objectives),
  // asi que casi siempre corre DESPUES de generate-questions y reutiliza la
  // taxonomia ya creada; si el profesor regenera antes de que exista, la crea.
  const closedConcepts = await getOrCreateModuleConcepts(supabase, moduleId, moduleRow.title);
  const conceptBlock = conceptTaxonomyPromptBlock(closedConcepts);
  // Reglas de estilo activas de la clase (fase 3 de «IA que aprende»). Corre como el profesor dueno: la RLS de ai_playbooks se lo permite.
  const playbookBlock = await loadStyleAndMemoryBlock(supabase, moduleRow.classroom_id, moduleId);

  // Lo que ya preguntan los OTROS modulos de la clase: se le dice a la IA y despues se descarta lo que aun asi repita.
  const sibling = await loadSiblingQuestions(supabase, supabase, moduleRow.classroom_id, moduleId);

  // De que trata este modulo y de que tratan los otros: sin esto se preguntaba por temas vecinos.
  const scope = await loadModuleScope(supabase, moduleId);

  // Minijuegos de la tanda activa: la lista de la CLASE es la de permitidos; si el
  // profesor fijo una lista para este modulo se usa esa (recortada a lo permitido),
  // y si no, se sortean hasta MAX_MINIGAMES_PER_BATCH de los permitidos. Antes, un
  // modulo sin lista propia se regeneraba SIN minijuegos aunque la clase los
  // tuviera habilitados.
  // Al COMPLETAR un pool a medias no se piden minijuegos de mas: reponer 3 preguntas
  // no debe traer 2 minijuegos nuevos encima. Solo cuando la tanda activa se arma
  // desde cero (modo 'replace', o un modulo sin ninguna activa).
  const activeMinigames = activeCount === questionCount
    ? resolveMinigames({ classAllowed: config.allowedMinigames, moduleChosen: moduleRow.minigame_types })
    : [];

  // Genera un lote de N preguntas en una sola llamada a Cohere. Separado en
  // funcion porque el pool completo (activo+backup, hasta 30) excedia el
  // limite DURO de salida del modelo (4096 tokens -- c4ai-aya-expanse-32b
  // rechaza con HTTP 400 pedir mas, verificado en vivo) y, sin ese limite
  // explicito, la respuesta se truncaba a mitad de un JSON en vez de fallar
  // con un error claro. Pedir el pool en 2 llamadas mas chicas (activas,
  // backup) en vez de 1 sola mantiene cada peticion comodamente por debajo
  // del techo. Los minijuegos (mas pesados en tokens) solo van en el batch
  // activo -- el backup es reserva simple, no necesita la misma variedad.
  const served: Served[] = [];
  async function generateBatch(count: number, minigames: string[]): Promise<{ raw: any[] | null; requested: Set<string> }> {
    if (count <= 0) return { raw: [], requested: new Set() };
    const built = buildGenerationPrompt({
      config,
      moduleTitle: moduleRow.title,
      scopeBlock: generatorScopeBlock(scope),
      context,
      classicCount: count,
      minigames,
      conceptBlock,
      playbookBlock: withEvidenceBlock(playbookBlock) + askedElsewhereBlock(sibling),
      useDoctrine: doctrineEnabled(),
    });
    return { raw: await callCohere(built.prompt, built.total, { teacherCreating: true, onServed: (s) => served.push(s) }), requested: new Set(built.requestedTypes) };
  }

  const [activeBatch, backupBatch] = await Promise.all([
    generateBatch(activeCount, activeMinigames),
    generateBatch(backupCount, []),
  ]);

  // El registro solo lo escribe la llave de servicio (migracion 130); a este punto ya se comprobo que el modulo es del profesor.
  await logGeneration(hasServiceRoleKey() ? createAdminSupabase() : null, { task: 'lesson_questions', classroomId: moduleRow.classroom_id, moduleId }, served);

  if (!activeBatch.raw && !backupBatch.raw) {
    return { ok: false, error: 'Cohere generation failed tras reintentos' };
  }

  const normalizeValidate = (batch: { raw: any[] | null; requested: Set<string> }) => {
    const normalized = (batch.raw ?? []).map(normalizeGeneratedQuestion);
    // Defensa en profundidad: el modelo puede ignorar "TIPOS PERMITIDOS". Lo que la
    // configuracion no pidio no se guarda.
    const { kept, dropped } = enforceAllowedTypes(normalized, batch.requested);
    if (dropped.length > 0) {
      console.warn('[REGENERATE_OFF_CONFIG]', { moduleId, descartadas: dropped.map((q: any) => q.type) });
    }
    const structurallyValid = kept.filter((q: any) => {
      const check = isValidQuestion(q);
      if (!check.valid) {
        console.warn('[REGENERATE_VALIDATION_FAILED]', { type: q.type, error: check.error });
      }
      return check.valid;
    });
    // JEV-2: ademas de la forma, el ejercicio tiene que poder CALIFICARSE (se simula la jugada perfecta con los calificadores del servidor). Lo que no, se descarta antes de guardar;
    // y como el borrado del pool viejo ('replace') va DESPUES de comprobar que algo sirve, un lote entero imposible no destruye el pool que ya habia.
    // Evidencia obligatoria (EVIDENCE_REQUIRED=on; apagada por defecto): solo pasan las clasicas con cita literal del material que recibio el generador.
    const evGate = gateEvidence(structurallyValid, context);
    if (evGate.dropped > 0) console.warn('[REGENERATE_EVIDENCE_GATE]', { moduleId, sinEvidencia: evGate.droppedNoEvidence, citaNoLiteral: evGate.droppedNotLiteral });
    const gate = gateGenerated(evGate.kept);
    logGateResult('REGENERATE', { moduleId }, gate);
    return gate.kept;
  };

  const activeValid = normalizeValidate(activeBatch);
  const backupValid = normalizeValidate(backupBatch);
  // Las dos tandas salen de llamadas distintas a la IA: se comparan juntas (y con el banco al completar). Gana la primera, o sea la activa.
  const unique = dropRepeated([...activeValid, ...backupValid], bankReferences(bankRows, allowedTypeSet(config)));
  if (unique.dropped.length > 0) console.warn('[REGENERATE_REPEATED_QUESTIONS]', { moduleId, ...repeatedSummary(unique.dropped) });
  const own = dropRepeatedAcrossModules(unique.kept, sibling, existingServable);
  if (own.dropped.length > 0) console.warn('[REGENERATE_REPEATED_ACROSS_MODULES]', { moduleId, descartadas: own.dropped.length });
  const isActive = new Set<any>(activeValid);
  const activeQuestions = own.kept.filter((q: any) => isActive.has(q));
  const backupQuestions = own.kept.filter((q: any) => !isActive.has(q));
  const validGenerated = own.kept;

  if (validGenerated.length === 0) {
    return { ok: false, error: unique.dropped.length + own.dropped.length > 0 ? 'Lo que pasó los filtros repetía preguntas que la clase ya tiene. No se guardó nada.' : 'No se genero ninguna pregunta valida' };
  }

  // Solo 'replace' borra el pool existente; 'fill' agrega a lo que ya hay.
  if (mode === 'replace') {
    // Los rechazos del PROFESOR no se borran al regenerar: son la memoria de correcciones (ya estan fuera de circulacion: rejected + is_backup).
    const { error: deleteError } = await supabase.from('lesson_questions').delete().eq('module_id', moduleId).or('reviewed_by.is.null,reviewed_by.neq.teacher,review_status.neq.rejected');
    if (deleteError) return { ok: false, error: deleteError.message };
  }

  const rows = [...activeQuestions, ...backupQuestions].map((q: any, i: number) => ({
    module_id: moduleId,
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
    is_backup: i >= activeQuestions.length,
    backup_pool_size: existingBackup + backupQuestions.length,
  }));

  const { error: insertError } = await supabase.from('lesson_questions').insert(rows);
  if (insertError) {
    return { ok: false, error: insertError.message };
  }

  return { ok: true, active: activeQuestions.length, backup: backupQuestions.length };
}
