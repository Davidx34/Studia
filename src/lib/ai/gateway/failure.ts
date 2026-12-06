import type { FailureKind } from './types';

// Clasifica una respuesta HTTP no exitosa. El 429 se separa en "por minuto" (esperar sirve) y "diaria" (no sirve hasta el
// reinicio): el texto del cuerpo es lo unico que los distingue entre proveedores.
export function classifyFailure(status: number, body: string, retryAfter?: string | null): { kind: FailureKind; retryAfterMs?: number } {
  const seconds = (() => {
    const n = Number(retryAfter);
    if (Number.isFinite(n) && n > 0) return n;
    // Gemini no manda la cabecera: la espera viene en el cuerpo ("retryDelay": "37s" o "Please retry in 12.5s").
    const hint = status === 429 ? body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"|retry in (\d+(?:\.\d+)?)\s*s\b/i) : null;
    return hint ? Number(hint[1] ?? hint[2]) : 0;
  })();
  const retryAfterMs = seconds > 0 ? Math.round(seconds * 1000) : undefined;
  if (status === 429) {
    // Topes largos, nombrados: no se arreglan esperando. Cohere (llave de prueba) avisa "limited to 1000 API calls / month"; Gemini, el tope de gasto o el credito agotado.
    const long = /per.?day|daily|\bRPD\b|\bTPD\b|calls\s*\/\s*month|per month|monthly|spend(ing)?[\s_-]*cap|credits?\s+(are\s+|is\s+)?depleted/i.test(body);
    // Un Retry-After de horas tambien delata una cuota diaria.
    if (long || (retryAfterMs ?? 0) > 15 * 60_000) return { kind: 'rate_daily', retryAfterMs };
    // El texto estandar de Gemini ("You exceeded your current quota") sale TAMBIEN en los limites por minuto: si el cuerpo dice que es por minuto o pide una espera corta, no es diario.
    // Darlo por diario apartaba el modelo hasta 8 horas y todo caia al respaldo.
    if (/per.?minute|\/\s*minute|\bRPM\b|\bTPM\b/i.test(body) || retryAfterMs !== undefined) return { kind: 'rate_minute', retryAfterMs };
    // "Cuota excedida" sin ninguna pista de cuando vuelve: se mantiene como larga.
    if (/quota.*(exceed|exhaust)|exceeded.*quota|insufficient_quota/i.test(body)) return { kind: 'rate_daily', retryAfterMs };
    return { kind: 'rate_minute', retryAfterMs };
  }
  if (status === 402) return { kind: 'payment' };
  if (status === 401 || status === 403) return { kind: 'auth' };
  if (status === 404) return { kind: 'not_found' };
  if (status === 408) return { kind: 'timeout' };
  if (status >= 500) return { kind: 'server' };
  return { kind: 'bad_request' };
}

// Motivo legible de un fallo HTTP, para diagnostico (ai:doctor): el mensaje que devuelve el proveedor ("Invalid API Token",
// "model not found"...), recortado y con cualquier cadena larga tapada por si algun proveedor repitiera una credencial.
export function safeErrorMessage(body: string): string | undefined {
  if (!body) return undefined;
  let msg = '';
  try {
    const j: any = JSON.parse(body);
    msg = String(j?.errors?.[0]?.message ?? j?.error?.message ?? j?.message ?? (typeof j?.error === 'string' ? j.error : '') ?? '');
  } catch {
    msg = body;
  }
  msg = msg.replace(/\s+/g, ' ').replace(/[A-Za-z0-9_\-.]{28,}/g, '[…]').trim().slice(0, 140);
  return msg || undefined;
}
