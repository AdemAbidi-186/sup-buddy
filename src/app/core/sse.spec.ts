import { parseSseBlock, readSse } from './sse';

/** Construit un flux à partir de morceaux, comme le ferait le réseau. */
function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function collect(chunks: string[]) {
  const messages: Array<{ event: string; data: string }> = [];
  for await (const message of readSse(streamOf(chunks))) messages.push(message);
  return messages;
}

describe('lecture du flux SSE du chat', () => {
  it('reconstitue un événement coupé entre deux paquets réseau', async () => {
    const messages = await collect(['event: token\ndata: {"text":"Bon', 'jour"}\n\n', 'event: done\ndata: {"mode":"mock"}\n\n']);

    expect(messages).toEqual([
      { event: 'token', data: '{"text":"Bonjour"}' },
      { event: 'done', data: '{"mode":"mock"}' },
    ]);
  });

  it('accepte les fins de ligne Windows et les données sur plusieurs lignes', async () => {
    const messages = await collect(['event: error\r\ndata: première ligne\r\ndata: seconde ligne\r\n\r\n']);

    expect(messages).toEqual([{ event: 'error', data: 'première ligne\nseconde ligne' }]);
  });

  it('ignore les commentaires de battement de cœur', async () => {
    const messages = await collect([': ping\n\n', 'event: token\ndata: {"text":"a"}\n\n', ': ping\n\n']);

    expect(messages).toEqual([{ event: 'token', data: '{"text":"a"}' }]);
  });

  it("traite le dernier bloc même s'il n'est pas terminé par une ligne vide", async () => {
    const messages = await collect(['event: conversation\ndata: {"conversationId":"abc"}']);

    expect(messages).toEqual([{ event: 'conversation', data: '{"conversationId":"abc"}' }]);
  });

  it('nomme « message » un bloc sans champ event', () => {
    expect(parseSseBlock('data: {"text":"x"}')).toEqual({ event: 'message', data: '{"text":"x"}' });
  });

  it('ne produit rien pour un bloc vide ou uniquement commenté', () => {
    expect(parseSseBlock(': ping')).toBeNull();
    expect(parseSseBlock('event: token')).toBeNull();
  });

  it('supporte un flux absent', async () => {
    const messages: unknown[] = [];
    for await (const message of readSse(null)) messages.push(message);
    expect(messages).toEqual([]);
  });
});
