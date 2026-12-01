// Importar estudiantes pegando o subiendo una hoja de calculo (CSV o texto copiado de Excel). Funciones puras.

export interface FilaImportada {
  grado: number;
  letra: string;
  apellidos: string;
  nombres: string;
  documento: string;
  fecha_nacimiento: string;
  acudiente: string;
  parentesco: string;
  telefono: string;
  correo: string;
}

export interface ResultadoLectura {
  filas: FilaImportada[];
  errores: { fila: number; motivo: string }[];
  /** Columnas del encabezado que no se reconocieron (se ignoran). */
  ignoradas: string[];
}

export const MAXIMO_FILAS = 1500;

export const PLANTILLA = ['Grado;Grupo;Apellidos;Nombres;Documento;Fecha de nacimiento;Acudiente;Parentesco;Telefono;Correo', '1;A;Pérez Gómez;Ana María;1000000001;2019-03-15;Luisa Gómez;Madre;3000000000;luisa@ejemplo.com'].join('\r\n');

const sinTildes = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const ENCABEZADOS: Record<string, keyof FilaImportada | 'curso'> = {
  grado: 'grado', grupo: 'letra', letra: 'letra', curso: 'curso',
  apellidos: 'apellidos', apellido: 'apellidos', nombres: 'nombres', nombre: 'nombres',
  documento: 'documento', identificacion: 'documento', 'numero de documento': 'documento', 'fecha de nacimiento': 'fecha_nacimiento', nacimiento: 'fecha_nacimiento',
  acudiente: 'acudiente', parentesco: 'parentesco', telefono: 'telefono', celular: 'telefono', correo: 'correo', email: 'correo',
};

const PALABRAS_GRADO: Record<string, number> = { transicion: 0, primero: 1, segundo: 2, tercero: 3, cuarto: 4, quinto: 5, sexto: 6, septimo: 7, octavo: 8, noveno: 9, decimo: 10, once: 11, undecimo: 11 };

/** Divide el texto en filas y celdas. Detecta tabulador (copiado de Excel), punto y coma o coma; respeta comillas. */
export function partir(texto: string): string[][] {
  const limpio = texto.replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!limpio) return [];
  const primera = limpio.split('\n', 1)[0];
  const sep = primera.includes('\t') ? '\t' : primera.split(';').length >= primera.split(',').length ? ';' : ',';
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = '';
  let comillas = false;
  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i];
    if (comillas) {
      if (c === '"' && limpio[i + 1] === '"') { celda += '"'; i++; }
      else if (c === '"') comillas = false;
      else celda += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(celda); celda = ''; }
    else if (c === '\n') { fila.push(celda); filas.push(fila); fila = []; celda = ''; }
    else celda += c;
  }
  fila.push(celda);
  filas.push(fila);
  return filas;
}

export function leerGrado(t: string): number | null {
  const v = sinTildes(t).replace(/[.°ºª]/g, '').replace(/\s+/g, '');
  if (v in PALABRAS_GRADO) return PALABRAS_GRADO[v];
  return /^\d{1,2}$/.test(v) && Number(v) <= 11 ? Number(v) : null;
}

/** «5A», «5.º B», «10-C», «Quinto A». */
export function leerCurso(t: string): { grado: number; letra: string } | null {
  const m = sinTildes(t).replace(/[.°ºª-]/g, ' ').trim().match(/^(\p{L}+|\d{1,2})\s*(\p{L})$/u) ?? sinTildes(t).match(/^(\d{1,2})([a-z])$/);
  if (!m) return null;
  const grado = leerGrado(m[1]);
  return grado === null ? null : { grado, letra: m[2].toUpperCase() };
}

export function leerFecha(t: string): string | null {
  const v = t.trim();
  if (!v) return '';
  const iso = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const latina = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const [a, m, d] = iso ? [iso[1], iso[2], iso[3]] : latina ? [latina[3], latina[2], latina[1]] : [];
  if (!a) return null;
  const fecha = new Date(Date.UTC(Number(a), Number(m) - 1, Number(d)));
  return fecha.getUTCFullYear() === Number(a) && fecha.getUTCMonth() === Number(m) - 1 && fecha.getUTCDate() === Number(d) ? fecha.toISOString().slice(0, 10) : null;
}

export function leerHoja(texto: string): ResultadoLectura {
  const celdas = partir(texto);
  const vacio: ResultadoLectura = { filas: [], errores: [], ignoradas: [] };
  if (celdas.length === 0) return { ...vacio, errores: [{ fila: 1, motivo: 'La hoja está vacía.' }] };
  const columnas = celdas[0].map((h) => ENCABEZADOS[sinTildes(h)] ?? null);
  const ignoradas = celdas[0].filter((_, i) => columnas[i] === null && celdas[0][i].trim());
  const tiene = (c: string) => columnas.includes(c as never);
  const faltan = [!tiene('apellidos') && 'Apellidos', !tiene('nombres') && 'Nombres', !(tiene('curso') || (tiene('grado') && tiene('letra'))) && 'Grado y Grupo (o Curso)'].filter(Boolean);
  if (faltan.length) return { ...vacio, ignoradas, errores: [{ fila: 1, motivo: `Faltan columnas: ${faltan.join(', ')}.` }] };
  if (celdas.length - 1 > MAXIMO_FILAS) return { ...vacio, ignoradas, errores: [{ fila: 1, motivo: `Máximo ${MAXIMO_FILAS} estudiantes por carga.` }] };

  const filas: FilaImportada[] = [];
  const errores: { fila: number; motivo: string }[] = [];
  const documentos = new Map<string, number>();
  celdas.slice(1).forEach((c, idx) => {
    const n = idx + 2;
    if (c.every((x) => !x.trim())) return;
    const d: Record<string, string> = {};
    columnas.forEach((col, i) => col && (d[col] = (c[i] ?? '').trim()));
    const curso = d.curso ? leerCurso(d.curso) : null;
    const grado = curso?.grado ?? leerGrado(d.grado ?? '');
    const letra = (curso?.letra ?? d.letra ?? '').toUpperCase();
    const nacimiento = leerFecha(d.fecha_nacimiento ?? '');
    const motivos = [
      grado === null && 'grado no válido',
      !/^[A-Z]$/.test(letra) && 'grupo no válido (una letra)',
      (d.apellidos ?? '').length < 2 && 'falta apellidos',
      (d.nombres ?? '').length < 2 && 'falta nombres',
      nacimiento === null && 'fecha de nacimiento no válida',
      d.acudiente && d.acudiente.length < 3 && 'nombre de acudiente muy corto',
    ].filter(Boolean);
    if (d.documento) {
      const antes = documentos.get(d.documento);
      if (antes) motivos.push(`documento repetido (fila ${antes})`);
      else documentos.set(d.documento, n);
    }
    if (motivos.length) return errores.push({ fila: n, motivo: motivos.join(', ') });
    filas.push({ grado: grado as number, letra, apellidos: d.apellidos, nombres: d.nombres, documento: d.documento ?? '', fecha_nacimiento: nacimiento ?? '', acudiente: d.acudiente ?? '', parentesco: d.parentesco ?? '', telefono: d.telefono ?? '', correo: d.correo ?? '' });
  });
  return { filas, errores, ignoradas };
}

/** Cuantos estudiantes por curso trae la hoja, para mostrar antes de confirmar. */
export function resumenPorCurso(filas: readonly FilaImportada[]): { curso: string; n: number }[] {
  const cuenta = new Map<string, number>();
  for (const f of filas) cuenta.set(`${f.grado}|${f.letra}`, (cuenta.get(`${f.grado}|${f.letra}`) ?? 0) + 1);
  return Array.from(cuenta, ([k, n]) => ({ curso: `${k.split('|')[0]}.º ${k.split('|')[1]}`, n })).sort((a, b) => a.curso.localeCompare(b.curso, 'es', { numeric: true }));
}
