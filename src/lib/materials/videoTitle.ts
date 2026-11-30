// Titulo publico de un video (oEmbed de YouTube), para no mostrarle al estudiante una direccion cruda. La direccion pedida es fija (solo cambia el id ya validado). Nunca lanza.
export async function videoTitle(id: string, doFetch: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await doFetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const title = ((await res.json()) as { title?: unknown }).title;
    return typeof title === 'string' && title.trim() ? title.trim().slice(0, 200) : null;
  } catch {
    return null;
  }
}
