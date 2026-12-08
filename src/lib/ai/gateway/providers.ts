import { isOpenRouterConfigured } from '@/lib/ai/openrouter';
import { aiProfile } from '@/lib/ai/geminiModels';
import { cohereCandidate } from './cohere';
import type { AiTask, Candidate } from './types';

// Catalogo de proveedores. Casi todos hablan la API "chat/completions" de OpenAI, asi que UN cliente generico los cubre;
// agregar uno es agregar una fila. Un proveedor esta ACTIVO solo si su(s) variable(s) de entorno existen.
//
// Los limites gratuitos cambian sin aviso (revisados en octubre de 2026 en fuentes de terceros; Google ya no los publica
// por modelo): la columna `free` es orientativa. Lo que cuenta es lo que diga la consola de cada proveedor.

export interface ProviderDef {
  id: string;
  label: string;
  // URL base de la API compatible con OpenAI. Admite {VARIABLE} (se rellena desde el entorno).
  baseUrl: string;
  keyEnv: string;
  extraEnv?: string[];
  jsonMode: boolean; // acepta response_format: { type: 'json_object' }
  tier: 'free' | 'paid' | 'self';
  free: string;
  signup: string;
  // Proveedor con adaptador propio (no usa el cliente generico).
  custom?: boolean;
}

export const PROVIDERS: ProviderDef[] = [
  {
    id: 'cerebras',
    label: 'Cerebras',
    baseUrl: 'https://api.cerebras.ai/v1',
    keyEnv: 'CEREBRAS_API_KEY',
    jsonMode: true,
    tier: 'free',
    free: '~30 peticiones/min y ~1 M de tokens/dia; muy rapido; sin tarjeta',
    signup: 'https://cloud.cerebras.ai',
  },
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyEnv: 'GROQ_API_KEY',
    jsonMode: true,
    tier: 'free',
    free: '~30 peticiones/min y ~1.000/dia en los modelos grandes (mas en los pequenos); sin tarjeta',
    signup: 'https://console.groq.com',
  },
  {
    id: 'mistral',
    label: 'Mistral (La Plateforme, plan Experiment)',
    baseUrl: 'https://api.mistral.ai/v1',
    keyEnv: 'MISTRAL_API_KEY',
    jsonMode: true,
    tier: 'free',
    free: 'plan gratuito con limites por minuto y por mes (se ven en la consola); pide telefono verificado y aceptar uso de datos para entrenar',
    signup: 'https://console.mistral.ai',
  },
  {
    id: 'gemini',
    label: 'Google Gemini (AI Studio)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyEnv: 'GEMINI_API_KEY',
    jsonMode: true,
    tier: 'free',
    free: 'solo modelos Flash; con llaves nuevas gemini-2.5-* da 404 (ya no disponible para usuarios nuevos); los 3.x responden; sin tarjeta; fuera de UE/UK los prompts pueden usarse para entrenar',
    signup: 'https://aistudio.google.com',
  },
  {
    id: 'github',
    label: 'GitHub Models',
    baseUrl: 'https://models.github.ai/inference',
    keyEnv: 'GITHUB_MODELS_TOKEN',
    jsonMode: true,
    tier: 'free',
    free: '~15 peticiones/min y 150-1.000/dia segun el modelo; contexto reducido; se usa un token personal con permiso "models"',
    signup: 'https://github.com/marketplace/models',
  },
  {
    id: 'nvidia',
    label: 'NVIDIA NIM (build.nvidia.com)',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    keyEnv: 'NVIDIA_API_KEY',
    jsonMode: false,
    tier: 'free',
    free: 'creditos/limites de prototipado (~1.000 peticiones/dia reportadas); verificacion de cuenta',
    signup: 'https://build.nvidia.com',
  },
  {
    id: 'cloudflare',
    label: 'Cloudflare Workers AI',
    baseUrl: 'https://api.cloudflare.com/client/v4/accounts/{CLOUDFLARE_ACCOUNT_ID}/ai/v1',
    keyEnv: 'CLOUDFLARE_API_TOKEN',
    extraEnv: ['CLOUDFLARE_ACCOUNT_ID'],
    jsonMode: false,
    tier: 'free',
    free: '10.000 "neurons"/dia compartidos entre modelos (se reinicia 00:00 UTC); contexto corto',
    signup: 'https://dash.cloudflare.com',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyEnv: 'OPENROUTER_API_KEY',
    jsonMode: false,
    tier: 'free',
    free: 'modelos ":free": 20/min y 50/dia (1.000/dia con >= 10 USD comprados en total); el resto de modelos es de pago por uso',
    signup: 'https://openrouter.ai',
    custom: true, // usa src/lib/ai/openrouter.ts (soporta Vercel Connect y su propia lista de respaldo)
  },
  {
    // Cohere (Aya Expanse 32B). No esta en las cadenas por defecto (su lugar depende del llamador: va PRIMERO en fichas, taxonomia y, por
    // defecto, en la generacion de preguntas; ver GENERATION_PRIMARY). Se puede poner en cualquier cadena con AI_CHAIN_<TAREA>="cohere:<modelo>,...".
    // Los limites de la llave de prueba son orientativos y NO estan verificados con la cuenta del proyecto.
    id: 'cohere',
    label: 'Cohere (Aya Expanse)',
    baseUrl: 'https://api.cohere.com/v2',
    keyEnv: 'COHERE_API_KEY',
    jsonMode: false,
    tier: 'free',
    free: 'llave de prueba gratuita con limite por minuto y por mes (se ven en el panel); uso comercial de pago',
    signup: 'https://dashboard.cohere.com',
    custom: true, // adaptador propio: src/lib/ai/gateway/cohere.ts (la API de Cohere no es compatible con OpenAI)
  },
  {
    id: 'openai',
    label: 'OpenAI (de pago)',
    baseUrl: 'https://api.openai.com/v1',
    keyEnv: 'OPENAI_API_KEY',
    jsonMode: true,
    tier: 'paid',
    free: 'sin nivel gratuito: el dia que haya presupuesto, solo pon la llave y entra en la cadena',
    signup: 'https://platform.openai.com',
  },
  {
    // Kimi (Moonshot AI). API compatible con OpenAI. NO esta en las cadenas por defecto: su modelo se elige con AI_CHAIN_<TAREA>,
    // por ejemplo AI_CHAIN_GENERATION="moonshot:<modelo>,gemini:gemini-3.5-flash-lite". Los nombres de modelo y el soporte de
    // response_format NO estan verificados con una llave real: `npm run ai:doctor` lista los modelos de la cuenta.
    id: 'moonshot',
    label: 'Moonshot AI (Kimi, de pago)',
    baseUrl: 'https://api.moonshot.ai/v1',
    keyEnv: 'MOONSHOT_API_KEY',
    jsonMode: true,
    tier: 'paid',
    free: 'sin nivel gratuito: se paga por tokens; pon la llave y elige el modelo con AI_CHAIN_<TAREA>',
    signup: 'https://platform.moonshot.ai',
  },
  {
    id: 'custom',
    label: 'Compatible con OpenAI (propio)',
    baseUrl: '{AI_CUSTOM_BASE_URL}',
    keyEnv: 'AI_CUSTOM_API_KEY',
    extraEnv: ['AI_CUSTOM_BASE_URL'],
    jsonMode: true,
    tier: 'self',
    free: 'cualquier servicio compatible: un LiteLLM/Portkey propio, Ollama, vLLM, Together, Fireworks, DeepSeek...',
    signup: 'https://docs.litellm.ai',
  },
];

const BY_ID = new Map(PROVIDERS.map((p) => [p.id, p]));
export const providerById = (id: string): ProviderDef | undefined => BY_ID.get(id);

type Env = Record<string, string | undefined>;

export function isProviderConfigured(p: ProviderDef, env: Env = process.env): boolean {
  if (p.id === 'openrouter') return isOpenRouterConfigured();
  return !!env[p.keyEnv] && (p.extraEnv ?? []).every((k) => !!env[k]);
}

export function resolveBaseUrl(p: ProviderDef, env: Env = process.env): string | null {
  let missing = false;
  const url = p.baseUrl.replace(/\{([A-Z_]+)\}/g, (_m, name: string) => {
    const v = env[name];
    if (!v) missing = true;
    return v ?? '';
  });
  return missing ? null : url.replace(/\/+$/, '');
}

// Cadenas por defecto, en orden de preferencia (calidad/velocidad primero). Los identificadores de modelo cambian con el
// tiempo: se pueden reemplazar por variable de entorno AI_CHAIN_<TAREA> ("proveedor:modelo,proveedor:modelo") y
// `npm run ai:doctor` comprueba cuales siguen existiendo.
export const DEFAULT_CHAINS: Record<AiTask, Candidate[]> = {
  // Modelos de Groq verificados con `npm run ai:doctor` en la cuenta del proyecto (2026-10-12): openai/gpt-oss-120b,
  // openai/gpt-oss-20b, qwen/qwen3.8-27b y allam-2-7b. Los Llama 3.x YA NO estan en esa cuenta (aunque su documentacion
  // publica aun los liste): no se usan aqui. Los de Cerebras, Mistral, GitHub, NVIDIA y Cloudflare son los identificadores
  // habituales y NO estan verificados (aun sin llave): el doctor dira cuales existen.

  // Generar preguntas/fichas: salida JSON larga, buen espanol, instrucciones largas. Gemini NO entra aqui a proposito: su llave
  // ya sostiene embeddings, juez, lectura de PDF y deteccion de temas con una cuota gratuita pequena.
  generation: [
    { provider: 'cerebras', model: 'gpt-oss-120b' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'groq', model: 'qwen/qwen3.8-27b' },
    { provider: 'mistral', model: 'mistral-small-latest' },
    { provider: 'github', model: 'openai/gpt-4.1-mini' },
    { provider: 'nvidia', model: 'meta/llama-3.3-70b-instruct' },
    { provider: 'cloudflare', model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast' },
    { provider: 'openrouter', model: 'auto' },
    { provider: 'openai', model: 'gpt-4.1-mini' },
    { provider: 'custom', model: 'default' },
  ],
  // Juzgar: determinista y de OTRA familia que el generador (Aya/Cohere genera; aqui Qwen, gpt-oss, Gemma, Gemini, Mistral).
  // Empieza por Qwen (familia distinta de gpt-oss, que es lo que mas genera en la cadena de arriba).
  judge: [
    { provider: 'groq', model: 'qwen/qwen3.8-27b' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'cerebras', model: 'gpt-oss-120b' },
    { provider: 'github', model: 'openai/gpt-4.1-mini' },
    { provider: 'mistral', model: 'mistral-small-latest' },
    { provider: 'gemini', model: 'gemini-3.5-flash' },
    { provider: 'nvidia', model: 'meta/llama-3.3-70b-instruct' },
    { provider: 'cloudflare', model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast' },
    { provider: 'openrouter', model: 'auto' },
    { provider: 'openai', model: 'gpt-4.1-mini' },
    { provider: 'custom', model: 'default' },
  ],
  // Analizar (temas, dificultad, clasificar): tarea corta y barata, sirve un modelo pequeno y rapido.
  analysis: [
    { provider: 'groq', model: 'openai/gpt-oss-20b' },
    { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    { provider: 'gemini', model: 'gemini-3.1-flash-lite' },
    { provider: 'mistral', model: 'mistral-small-latest' },
    { provider: 'cerebras', model: 'gpt-oss-120b' },
    { provider: 'openrouter', model: 'auto' },
    { provider: 'openai', model: 'gpt-4.1-mini' },
    { provider: 'custom', model: 'default' },
  ],
  study: [
    { provider: 'cerebras', model: 'gpt-oss-120b' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'groq', model: 'qwen/qwen3.8-27b' },
    { provider: 'mistral', model: 'mistral-small-latest' },
    { provider: 'openrouter', model: 'auto' },
    { provider: 'openai', model: 'gpt-4.1-mini' },
    { provider: 'custom', model: 'default' },
  ],
};

// Perfil con presupuesto (AI_PROFILE=paid): estos candidatos van PRIMERO y el resto de la cadena por defecto queda de respaldo, asi
// que si Gemini falla o no tiene llave, todo sigue como antes. Medido con la llave del proyecto el 2026-10-26: gemini-3.5-flash-lite y
// gemini-3.5-flash existen y devuelven JSON valido. En el juez, el modelo de la rama directa de Gemini sale de geminiModels.ts.
export const PAID_HEADS: Record<AiTask, Candidate[]> = {
  generation: [{ provider: 'gemini', model: 'gemini-3.5-flash-lite' }],
  judge: [{ provider: 'gemini', model: 'gemini-3.5-flash' }],
  analysis: [{ provider: 'gemini', model: 'gemini-3.5-flash-lite' }],
  study: [{ provider: 'gemini', model: 'gemini-3.5-flash-lite' }],
};

// Cadena por defecto de una tarea segun el perfil (sin duplicar candidatos).
export function defaultChain(task: AiTask, env: Env = process.env): Candidate[] {
  if (aiProfile(env) !== 'paid') return DEFAULT_CHAINS[task];
  const seen = new Set<string>();
  return [...PAID_HEADS[task], ...DEFAULT_CHAINS[task]].filter((c) => {
    const k = `${c.provider}:${c.model}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// "proveedor:modelo,proveedor:modelo" -> candidatos. Lo invalido se ignora.
export function parseChain(raw: string | undefined): Candidate[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const i = s.indexOf(':');
      return i > 0 ? { provider: s.slice(0, i).trim(), model: s.slice(i + 1).trim() } : null;
    })
    .filter((c): c is Candidate => !!c && !!c.model && BY_ID.has(c.provider));
}

// MODO SOLO GEMINI (AI_GEMINI_ONLY=1, y solo con llave de Gemini): todas las tareas de texto usan unicamente modelos de Gemini; nada baja a Cohere, Groq ni los demas.
// Motivo: el respaldo daba respuestas de menor calidad sin que el profesor lo notara. A cambio, si Gemini no responde, la tarea falla con aviso en vez de degradarse: por eso en este modo el
// router reintenta 2 veces al mismo modelo antes de pasar al siguiente de Gemini. NO toca los embeddings (cambiar de proveedor obliga a recalcular todo el material). Reversible: quitar la variable.
export const geminiOnly = (env: Env = process.env): boolean => env.AI_GEMINI_ONLY?.trim() === '1' && !!env.GEMINI_API_KEY?.trim();

const FLASH: Candidate = { provider: 'gemini', model: 'gemini-3.5-flash' };
const FLASH_LITE: Candidate = { provider: 'gemini', model: 'gemini-3.5-flash-lite' };
const FLASH_LITE_31: Candidate = { provider: 'gemini', model: 'gemini-3.1-flash-lite' };

// Orden en modo solo Gemini: el modelo de mejor calidad primero (medido el 2026-11-30: generar preguntas, Flash 96 % aprobadas y Flash-Lite 79 %); el mas pequeno solo de respaldo.
export const GEMINI_ONLY_CHAINS: Record<AiTask, Candidate[]> = {
  generation: [FLASH, FLASH_LITE],
  judge: [FLASH, FLASH_LITE],
  analysis: [FLASH_LITE, FLASH_LITE_31, FLASH],
  study: [FLASH, FLASH_LITE],
};

// Cadena efectiva de una tarea: la del entorno si existe, si no la de por defecto; y SOLO con proveedores activos.
export function chainFor(task: AiTask, env: Env = process.env): Candidate[] {
  if (geminiOnly(env)) {
    // AI_CHAIN_<TAREA> se respeta, pero solo sus candidatos de Gemini.
    const mine = parseChain(env[`AI_CHAIN_${task.toUpperCase()}`]).filter((c) => c.provider === 'gemini');
    return (mine.length > 0 ? mine : GEMINI_ONLY_CHAINS[task]).filter((c) => !!BY_ID.get(c.provider) && isProviderConfigured(BY_ID.get(c.provider)!, env));
  }
  const fromEnv = parseChain(env[`AI_CHAIN_${task.toUpperCase()}`]);
  const base = fromEnv.length > 0 ? fromEnv : defaultChain(task, env);
  return base.filter((c) => {
    const p = BY_ID.get(c.provider);
    return !!p && isProviderConfigured(p, env);
  });
}

// La cadena de una tarea con Cohere puesto al principio o al final, si hay llave y la cadena no lo nombra ya (si el entorno lo puso en la
// cadena, se respeta su lugar). Cohere no esta en las cadenas por defecto porque su lugar depende de quien llama.
export function chainWithCohere(task: AiTask, position: 'first' | 'last', env: Env = process.env): Candidate[] {
  const base = chainFor(task, env);
  if (geminiOnly(env)) return base; // solo Gemini: Cohere no entra
  if (!env.COHERE_API_KEY || base.some((c) => c.provider === 'cohere')) return base;
  const co = cohereCandidate(env);
  return position === 'first' ? [co, ...base] : [...base, co];
}

export function hasProviderFor(task: AiTask, env: Env = process.env): boolean {
  return chainFor(task, env).length > 0;
}
