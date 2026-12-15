import { tmpdir } from 'os';
import { AiSettingsService } from '../src/rag-client/ai-settings.service';
import { AssistantSettingsService } from '../src/rag-client/assistant-settings.service';
import { RagClientService } from '../src/rag-client/rag-client.service';
import { ChatTurn, RagAskBody, RagEvent } from '../src/rag-client/rag-events';
import { DbService } from '../src/storage/db.service';

const ASSISTANT = new AssistantSettingsService({ dataDir: tmpdir() } as unknown as DbService);
const LOCAL = { online: false, headers: () => ({}) } as unknown as AiSettingsService;

const base = (texts: string[]) =>
  ({
    data: {
      documents: [{ id: 'd1', title: 'Cours', subject: 'Optique', status: 'indexed' }],
      passages: texts.map((text, i) => ({ id: `p${i}`, documentId: 'd1', page: i + 1, text })),
    },
  }) as unknown as DbService;

describe('rag-client', () => {
  const previousMode = process.env.RAG_MODE;
  const previousFetch = global.fetch;

  afterEach(() => {
    process.env.RAG_MODE = previousMode;
    global.fetch = previousFetch;
  });

  const live = (db: DbService, reply: () => Response) => {
    process.env.RAG_MODE = 'live';
    const sent: RagAskBody[] = [];
    global.fetch = (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string) as RagAskBody);
      return reply();
    }) as unknown as typeof fetch;
    return { client: new RagClientService(db, LOCAL, ASSISTANT), sent };
  };
  const collect = async (stream: AsyncGenerator<RagEvent>) => {
    const events: RagEvent[] = [];
    for await (const event of stream) events.push(event);
    return events;
  };
  const sourcesIn = (events: RagEvent[]) => events.flatMap(e => (e.event === 'sources' ? [e.data.sources] : []));

  it('envoie assez de candidats pour que le reclassement puisse trier', async () => {
    const { client, sent } = live(base(Array.from({ length: 30 }, (_, i) => `photodiode passage ${i}`)), () => Response.json({ content: 'ok', sources: [] }));
    expect((await client.ask('photodiode', 'all')).mode).toBe('live');
    expect(sent[0].passages).toHaveLength(20);
  });

  it('cherche aussi le sujet des questions précédentes', async () => {
    const { client, sent } = live(base(['La photodiode PIN a une région intrinsèque.', 'Les avantages du leasing.', 'Le bruit thermique.']), () => new Response('', { status: 503 }));
    const history: ChatTurn[] = [
      { role: 'user', content: "Qu'est-ce qu'une photodiode PIN ?" },
      { role: 'assistant', content: 'Le bruit thermique.' },
    ];
    await collect(client.askStream('Quels sont ses avantages ?', 'all', history));
    expect(sent[0].passages.map(p => p.pageNumber).sort()).toEqual([1, 2]);
  });

  it('ne montre aucune source tant que le service IA ne les a pas choisies', async () => {
    const sse = 'event: token\ndata: {"text":"Rien à ce sujet."}\n\nevent: sources\ndata: {"sources":[],"mode":"live"}\n\nevent: done\ndata: {"mode":"live","usedMs":1}\n\n';
    const { client } = live(base(['La loi de Poisson.']), () => new Response(sse));
    expect(sourcesIn(await collect(client.askStream('Une recette de poisson ?', 'all')))).toEqual([[]]);
  });

  it('répond seul, avec ses sources, si Ollama est arrêté', async () => {
    const { client } = live(base(['La photodiode convertit la lumière.', 'Autre sujet.']), () => new Response('', { status: 503 }));
    const events = await collect(client.askStream('photodiode', 'all'));
    expect(sourcesIn(events).at(-1)!.map(s => s.pageNumber)).toEqual([1]);
    expect(events.at(-1)).toMatchObject({ event: 'done', data: { mode: 'mock' } });
  });

  it('explique pourquoi le modèle n’a pas répondu', async () => {
    const reason = async (reply: () => Response) => {
      const { client } = live(base(['La photodiode convertit la lumière.']), reply);
      const events = await collect(client.askStream('photodiode', 'all'));
      expect(events.filter(e => e.event === 'done')).toHaveLength(1);
      return events.at(-1);
    };
    const stopped = await reason(() => Response.json({ detail: "Ollama n'est pas démarré." }, { status: 503 }));
    expect(stopped).toMatchObject({ data: { mode: 'mock', fallback: "Ollama n'est pas démarré." } });

    const sse = 'event: error\ndata: {"message":"Le quota est épuisé."}\n\nevent: done\ndata: {"mode":"live","usedMs":1}\n\n';
    expect(await reason(() => new Response(sse))).toMatchObject({ data: { mode: 'mock', fallback: 'Le quota est épuisé.' } });

    const unreachable = await reason(() => {
      throw new TypeError('fetch failed');
    });
    expect(unreachable).toMatchObject({ data: { mode: 'mock', fallback: "Le service IA n'est pas démarré." } });
  });

  it('sans IA, ne répond pas à côté sur la foi d’un seul mot commun', async () => {
    process.env.RAG_MODE = 'mock';
    const client = new RagClientService(base(['La loi de Poisson approche la loi binomiale.', 'La photodiode convertit la lumière.']), LOCAL, ASSISTANT);
    expect((await client.ask('Donne-moi une recette de couscous au poisson', 'all')).sources).toEqual([]);
    expect((await client.ask('Comment fonctionne la photosynthèse ?', 'all')).sources).toEqual([]);
    expect((await client.ask('Comment fonctionne la photodiode ?', 'all')).sources).toHaveLength(1);
  });
});
