import { describe, it, expect } from 'vitest';
import { rankSpanishVoices, voiceQuality } from './voices';
import { forVoice } from './speech';

const v = (name: string, lang: string, localService = true) => ({ voiceURI: name, name, lang, localService });

describe('voces', () => {
  const all = [
    v('Microsoft Raul - Spanish (Mexico)', 'es-MX'),
    v('Microsoft Mark - English (United States)', 'en-US'),
    v('Google español', 'es-ES', false),
    v('Microsoft Elvira Online (Natural) - Spanish (Spain)', 'es-ES', false),
    v('Microsoft Salome Online (Natural) - Spanish (Colombia)', 'es-CO', false),
    v('eSpeak Spanish', 'es'),
  ];
  it('REGRESION: la voz natural gana a la instalada robotica (antes se elegia la instalada)', () => {
    expect(rankSpanishVoices(all).map((x) => x.name.split(' ').slice(0, 2).join(' '))).toEqual([
      'Microsoft Salome',
      'Microsoft Elvira',
      'Google español',
      'Microsoft Raul',
      'eSpeak Spanish',
    ]);
  });
  it('reconoce la calidad por el nombre', () => {
    expect(voiceQuality(v('Mónica (Mejorada)', 'es-MX'))).toBe('natural');
    expect(voiceQuality(v('Google español de Estados Unidos', 'es-US', false))).toBe('buena');
    expect(voiceQuality(v('Microsoft Sabina', 'es-MX'))).toBe('basica');
  });
  it('sin voces en español no devuelve ninguna', () => {
    expect(rankSpanishVoices([v('Zira', 'en-US')])).toEqual([]);
  });
});

describe('texto para la voz', () => {
  it('completa abreviaturas y cierra con punto para que baje el tono', () => {
    expect(forVoice('Costo fijo')).toBe('Costo fijo.');
    expect(forVoice('Pan, leche, etc.')).toBe('Pan, leche, etcétera.');
    expect(forVoice('max U s.a la restriccion, p. ej. el ingreso:')).toBe('max U sujeto a la restriccion, por ejemplo el ingreso:');
    expect(forVoice('¿Y ahora?')).toBe('¿Y ahora?');
  });
});
