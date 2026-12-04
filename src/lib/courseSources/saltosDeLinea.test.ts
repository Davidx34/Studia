import { describe, expect, it } from 'vitest';
import { extractSourceText } from './extract';
import { tidyItems } from './answerKey';
import type { ExamItem } from './types';

describe('texto pegado con saltos de linea de Windows', () => {
  it('se unifican, y la clave de respuestas se lee', async () => {
    const pasted = ['Examen final de ciencias', '1. Como se llama el paso de liquido a vapor del agua?', '2. Como se llama el agua en estado solido?', '', 'Clave: 1-evaporacion, 2-hielo'].join('\r\n');
    const r = await extractSourceText('Texto pegado.txt', new TextEncoder().encode(pasted));
    if (!r.ok) throw new Error(r.message);
    expect(r.text).not.toContain('\r');
    const item = (statement: string): ExamItem => ({ statement, type: 'short_answer', topic: '', answer: null, quote: '' });
    const out = tidyItems([item('Como se llama el paso de liquido a vapor del agua?'), item('Como se llama el agua en estado solido?')], r.text);
    expect(out.map((i) => i.answer)).toEqual(['evaporacion', 'hielo']);
  });
});
