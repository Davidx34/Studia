// Convierte el texto de un material en frases para escuchar. Puro: sin navegador ni red.
//  - `text` es lo que se ve (conserva las formulas en $...$ para dibujarlas).
//  - `spoken` es lo que dice la voz: sin marcas de Markdown y con las formulas en palabras.

export interface Sentence {
  text: string;
  spoken: string;
}

export interface Section {
  title: string;
  sentences: Sentence[];
}

const MAX_SENTENCE = 220; // las voces del navegador se cortan con textos muy largos

const GREEK: Record<string, string> = {
  alpha: 'alfa', beta: 'beta', gamma: 'gama', delta: 'delta', epsilon: 'épsilon', varepsilon: 'épsilon', theta: 'theta', lambda: 'lambda', mu: 'mu',
  pi: 'pi', rho: 'ro', sigma: 'sigma', tau: 'tau', phi: 'fi', varphi: 'fi', omega: 'omega', eta: 'eta', kappa: 'kapa', xi: 'xi', psi: 'psi', chi: 'ji', nu: 'nu',
};

const SYMBOLS: Record<string, string> = {
  cdot: 'por', times: 'por', div: 'entre', pm: 'más menos', leq: 'menor o igual que', le: 'menor o igual que', geq: 'mayor o igual que', ge: 'mayor o igual que',
  neq: 'distinto de', approx: 'aproximadamente', equiv: 'equivale a', to: 'tiende a', rightarrow: 'tiende a', Rightarrow: 'implica', Leftrightarrow: 'si y solo si',
  infty: 'infinito', partial: 'parcial', sum: 'sumatoria', prod: 'productoria', int: 'integral', max: 'máximo', min: 'mínimo', ln: 'logaritmo natural de',
  log: 'logaritmo de', exp: 'exponencial de', lim: 'límite', in: 'en', forall: 'para todo', exists: 'existe', succ: 'se prefiere a', succeq: 'es al menos tan bueno como',
  prec: 'es peor que', sim: 'indiferente a', cup: 'unión', cap: 'intersección', subset: 'subconjunto de', nabla: 'nabla', Delta: 'delta', Sigma: 'sigma',
};

/** Una formula en LaTeX, dicha en español. */
export function speakMath(latex: string): string {
  let s = ` ${latex} `;
  s = s.replace(/\\(?:text|mathrm|mathbf|mathit|mathbb|mathcal|operatorname)\s*\{([^{}]*)\}/g, ' $1 ');
  s = s.replace(/\\(?:left|right|big|Big|displaystyle|limits)\b/g, ' ');
  // Entornos (casos, matrices, alineados): cada renglon se dice como una pausa.
  s = s.replace(/\\begin\{cases\}/g, ' por casos: ').replace(/\\(?:begin|end)\{[a-zA-Z*]+\}/g, ' ');
  s = s.replace(/\\\\/g, ' ; ').replace(/\\(?:quad|qquad)\b|\\[,;:! ]|&/g, ' ');
  // Subindices y superindices antes que las fracciones, para que sus llaves no estorben.
  s = s.replace(/\^\s*\{\s*\*\s*\}|\^\s*\*/g, ' estrella ');
  s = s.replace(/\^\s*\{\s*2\s*\}|\^\s*2/g, ' al cuadrado ');
  s = s.replace(/\^\s*\{\s*3\s*\}|\^\s*3/g, ' al cubo ');
  s = s.replace(/\^\s*\{([^{}]*)\}|\^\s*(\\[a-zA-Z]+|[a-zA-Z0-9])/g, (_m, a, b) => ` elevado a ${a ?? b} `);
  s = s.replace(/_\s*\{([^{}]*)\}|_\s*(\\[a-zA-Z]+|[a-zA-Z0-9])/g, (_m, a, b) => ` sub ${a ?? b} `);
  // Fracciones y raices, de dentro hacia fuera.
  for (let i = 0; i < 4; i++) {
    s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, ' $1 sobre $2 ');
    s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, ' raíz de $1 ');
  }
  s = s.replace(/\\([a-zA-Z]+)/g, (_m, name) => ` ${GREEK[name] ?? GREEK[name.toLowerCase()] ?? SYMBOLS[name] ?? name} `);
  s = s.replace(/<=/g, ' menor o igual que ').replace(/>=/g, ' mayor o igual que ');
  s = s.replace(/=/g, ' igual a ').replace(/\+/g, ' más ').replace(/-/g, ' menos ').replace(/\//g, ' entre ').replace(/</g, ' menor que ').replace(/>/g, ' mayor que ').replace(/%/g, ' por ciento ');
  return s.replace(/[{}\\|]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Un «$» solo abre formula si no le sigue un espacio, y solo la cierra si no lo precede uno ni le sigue un numero (asi «$20 y $40» son precios).
const MATH = /\$\$[\s\S]+?\$\$|\$(?!\s)(?:[^$\n]*[^$\s])?\$(?!\d)|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]/g;
// El peso escrito «\$» se aparta mientras se buscan las formulas.
const MONEY = '\u0001';

export function spokenText(text: string): string {
  return text
    .replace(MATH, (m) => ` ${speakMath(m.replace(/^\$\$|\$\$$|^\$|\$$|^\\[([]|\\[)\]]$/g, ''))} `)
    .replace(/https?:\/\/\S+/g, 'enlace')
    .replace(/[*_`~#>|]+/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// Abreviaturas que las voces deletrean o leen como fin de frase.
const ABBREVIATIONS: [RegExp, string][] = [
  [/\betc\./gi, 'etcétera'],
  [/\bp\.\s?ej\./gi, 'por ejemplo'],
  [/\bs\.\s?a\.?(?=\s)/gi, 'sujeto a'],
  [/\bvs\./gi, 'contra'],
  [/\bfig\./gi, 'figura'],
  [/\bpág\./gi, 'página'],
];

/** Lo que se le entrega a la voz: abreviaturas completas y un punto al final, para que baje el tono (titulos y viñetas no lo traen). */
export function forVoice(spoken: string): string {
  const text = ABBREVIATIONS.reduce((s, [from, to]) => s.replace(from, to), spoken).trim();
  return /[.!?:;…]["»)\]]?$/.test(text) ? text : `${text}.`;
}

// Quita las marcas de formato de una linea, sin tocar las formulas.
function stripMarkdown(line: string): string {
  const math: string[] = [];
  const held = line.replace(MATH, (m) => `\u0000${math.push(m) - 1}\u0000`);
  const clean = held
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/^\s{0,3}(?:[-*+•]|\d{1,2}[.)])\s+/, '')
    .replace(/^\s{0,3}>\s?/, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1');
  return clean.replace(/\u0000(\d+)\u0000/g, (_m, i) => math[Number(i)]).trim();
}

const STARTS_BLOCK = /^\s{0,3}(?:#{1,6}\s|[-*+•]\s|\d{1,2}[.)]\s|>|\|)/;

// Lineas -> parrafos: las lineas partidas de un PDF se vuelven a unir; titulos, vinetas y filas de tabla van aparte.
function paragraphs(body: string): string[] {
  const out: string[] = [];
  let current = '';
  const flush = () => {
    if (current.trim()) out.push(current.trim());
    current = '';
  };
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    // Vacias, separadores y numeros de pagina sueltos.
    if (!line || /^[-=*_|:\s]{3,}$/.test(line) || /^\d{1,4}$/.test(line)) {
      flush();
      continue;
    }
    if (line.startsWith('|')) {
      flush();
      const cells = line.split('|').map((c) => stripMarkdown(c)).filter(Boolean);
      if (cells.length) out.push(cells.join(', '));
      continue;
    }
    if (STARTS_BLOCK.test(raw)) {
      flush();
      const clean = stripMarkdown(line);
      if (/^#{1,6}\s/.test(line)) {
        if (clean) out.push(clean);
      } else current = clean;
      continue;
    }
    current = current ? `${current} ${stripMarkdown(line)}` : stripMarkdown(line);
  }
  flush();
  return out;
}

function cutLong(sentence: string): string[] {
  const out: string[] = [];
  let rest = sentence;
  while (rest.length > MAX_SENTENCE) {
    const window = rest.slice(0, MAX_SENTENCE);
    // Se corta en una pausa natural y nunca dentro de una formula.
    const comma = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '));
    let at = comma > 60 ? comma + 1 : window.lastIndexOf(' ');
    const formula = Array.from(rest.matchAll(MATH)).find((m) => at > m.index! && at < m.index! + m[0].length);
    // Si el corte cae dentro de una formula, se corta antes de ella; si la frase empieza con la formula, despues.
    if (formula) at = formula.index! > 0 ? formula.index! : formula[0].length;
    if (at <= 0 || at >= rest.length) break;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export function splitSentences(paragraph: string): string[] {
  const math: string[] = [];
  const held = paragraph.replace(MATH, (m) => `\u0000${math.push(m) - 1}\u0000`);
  const parts: string[] = [];
  let start = 0;
  // Fin de frase: signo seguido de espacio y de algo que empieza otra frase.
  const end = /[.!?]["»)]?\s+(?=[A-ZÁÉÍÓÚÑ¿¡"«(\u0000])/g;
  for (let m = end.exec(held); m; m = end.exec(held)) {
    parts.push(held.slice(start, m.index + m[0].length));
    start = m.index + m[0].length;
  }
  parts.push(held.slice(start));
  return parts
    .map((p) => p.replace(/\u0000(\d+)\u0000/g, (_m, i) => math[Number(i)]).trim())
    .filter(Boolean)
    .flatMap(cutLong);
}

const HEADER = /^\s*\[Secci[oó]n:\s*([^\]]*)\]\s*\n?/;
const key = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Fragmentos del material -> secciones para escuchar, sin repetir el solape entre un fragmento y el anterior. */
export function toSections(chunks: readonly { content: string }[]): Section[] {
  const sections: Section[] = [];
  let previous = '';
  chunks.forEach((chunk) => {
    const header = chunk.content.match(HEADER);
    const body = chunk.content.replace(HEADER, '').replace(/\\\$/g, MONEY);
    const all = paragraphs(body).flatMap(splitSentences);
    let from = 0;
    // Solo se saltan las frases INICIALES que ya sonaron al final del fragmento anterior.
    while (from < all.length && previous.includes(key(all[from]))) from++;
    previous = key(all.join(' '));
    const sentences = all
      .slice(from)
      .map((text) => ({ text: text.split(MONEY).join('\\$'), spoken: spokenText(text).split(MONEY).join('$') }))
      .filter((s) => /[\p{L}\p{N}]/u.test(s.spoken));
    if (sentences.length === 0) return;
    const title = (header?.[1] ?? '').trim();
    const last = sections[sections.length - 1];
    if (last && title && last.title === title) last.sentences.push(...sentences);
    else sections.push({ title: title || `Parte ${sections.length + 1}`, sentences });
  });
  return sections;
}

/** Minutos aproximados de escucha a la velocidad dada (unas 150 palabras por minuto a 1x). */
export function listeningMinutes(sections: readonly Section[], rate = 1): number {
  const words = sections.reduce((n, s) => n + s.sentences.reduce((m, x) => m + x.spoken.split(/\s+/).length, 0), 0);
  return Math.max(1, Math.round(words / (150 * rate)));
}
