/* Lecture d'un flux SSE (`text/event-stream`) renvoyé par le service IA.
   Gère les blocs coupés entre deux paquets réseau et les lignes `data:` multiples. */

export interface SseMessage {
  event: string;
  data: string;
}

/** Découpe le tampon au premier séparateur de bloc (`\n\n` ou `\r\n\r\n`). */
function takeBlock(buffer: string): { block: string; rest: string } | null {
  const match = /\r?\n\r?\n/.exec(buffer);
  if (!match) return null;
  return { block: buffer.slice(0, match.index), rest: buffer.slice(match.index + match[0].length) };
}

/** Transforme un bloc SSE en message, ou null si le bloc ne porte que des commentaires. */
export function parseSseBlock(block: string): SseMessage | null {
  let event = 'message';
  const data: string[] = [];

  for (const rawLine of block.split(/\r?\n/)) {
    if (!rawLine || rawLine.startsWith(':')) continue;
    const separator = rawLine.indexOf(':');
    const field = separator === -1 ? rawLine : rawLine.slice(0, separator);
    let value = separator === -1 ? '' : rawLine.slice(separator + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }

  if (!data.length) return null;
  return { event, data: data.join('\n') };
}

/** Parcourt un flux SSE jusqu'à la fermeture. */
export async function* readSse(body: ReadableStream<Uint8Array> | null): AsyncGenerator<SseMessage> {
  if (!body) return;

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      for (let next = takeBlock(buffer); next; next = takeBlock(buffer)) {
        buffer = next.rest;
        const message = parseSseBlock(next.block);
        if (message) yield message;
      }
    }

    buffer += decoder.decode();
    const last = parseSseBlock(buffer);
    if (last) yield last;
  } finally {
    reader.releaseLock();
  }
}
