import { RagClientService } from '../src/rag-client/rag-client.service';
import { RagAskBody } from '../src/rag-client/rag-events';
import { DbService } from '../src/storage/db.service';

describe('rag-client en mode live', () => {
  const previousMode = process.env.RAG_MODE;
  const previousFetch = global.fetch;

  afterEach(() => {
    process.env.RAG_MODE = previousMode;
    global.fetch = previousFetch;
  });

  it('envoie plus de candidats que de sources affichées, pour que le reclassement puisse trier', async () => {
    process.env.RAG_MODE = 'live';
    const db = {
      data: {
        documents: [{ id: 'd1', title: 'Cours', subject: 'Optique', status: 'indexed' }],
        passages: Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, documentId: 'd1', page: i + 1, text: `photodiode passage ${i}` })),
      },
    } as unknown as DbService;

    let sent: RagAskBody | undefined;
    global.fetch = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(init.body as string) as RagAskBody;
      return new Response(JSON.stringify({ content: 'ok', sources: [] }));
    }) as unknown as typeof fetch;

    const client = new RagClientService(db);
    const answer = await client.ask('photodiode', 'all');

    expect(answer.mode).toBe('live');
    expect(sent!.passages).toHaveLength(20);
    expect(client.retrieve('photodiode', 'all')).toHaveLength(4);
  });
});
