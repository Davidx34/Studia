/** Numero con coma decimal, como se escribe en Colombia. */
export const coma = (n: number | null) => (n === null ? '—' : String(n).replace('.', ','));
