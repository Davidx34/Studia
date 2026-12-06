import { describe, expect, it } from 'vitest';
import { classifyFailure } from './failure';

const GEMINI = 'You exceeded your current quota, please check your plan and billing details.';
const gemini = (quotaId: string, delay = '37s') =>
  JSON.stringify([{ error: { code: 429, message: GEMINI, status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId }] }, { retryDelay: delay }] } }]);

describe('429: límite por minuto frente a tope largo', () => {
  it('el texto «exceeded your current quota» de un límite por minuto no aparta el modelo todo el día', () => {
    expect(classifyFailure(429, gemini('GenerateRequestsPerMinutePerProjectPerModel'))).toEqual({ kind: 'rate_minute', retryAfterMs: 37_000 });
  });

  it('una cuota por día sigue siendo diaria aunque proponga esperar segundos', () => {
    expect(classifyFailure(429, gemini('GenerateRequestsPerDayPerProjectPerModel-FreeTier')).kind).toBe('rate_daily');
  });

  it('una espera corta escrita en el mensaje también cuenta como límite corto', () => {
    expect(classifyFailure(429, `${GEMINI} Please retry in 12.5s.`)).toEqual({ kind: 'rate_minute', retryAfterMs: 12_500 });
  });

  it('el tope de gasto y el crédito agotado no se arreglan esperando', () => {
    expect(classifyFailure(429, 'Your project has exceeded its monthly spending cap.').kind).toBe('rate_daily');
    expect(classifyFailure(429, 'Your project has exceeded its spend cap.').kind).toBe('rate_daily');
    expect(classifyFailure(429, 'Your prepayment credits are depleted.').kind).toBe('rate_daily');
  });

  it('cuota excedida sin ninguna pista se mantiene como larga', () => {
    expect(classifyFailure(429, GEMINI).kind).toBe('rate_daily');
    expect(classifyFailure(429, '{"error":{"code":"insufficient_quota"}}').kind).toBe('rate_daily');
  });

  it('fuera del 429 no se lee espera del cuerpo', () => {
    expect(classifyFailure(503, 'retry in 5s')).toEqual({ kind: 'server' });
  });
});
