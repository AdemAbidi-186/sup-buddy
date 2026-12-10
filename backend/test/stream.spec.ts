import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'fs';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';

/* Base neuve dans un dossier temporaire, comme api.spec.ts */
const dataDir = mkdtempSync(join(tmpdir(), 'supbuddy-stream-'));
process.env.DATA_DIR = dataDir;
process.env.RAG_MODE = 'mock';

import { AppModule } from '../src/app.module';
import { readSse } from '../src/rag-client/sse';

interface StreamEvent {
  event: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
}

describe('chat en flux (SSE)', () => {
  let app: INestApplication;
  let server: Server;
  let base: string;
  let token: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    server = app.getHttpServer() as Server;
    await new Promise<void>(resolve => server.listen(0, resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'demo@supbuddy.tn', password: 'demo1234' }),
    });
    token = ((await login.json()) as { token: string }).token;
  });

  afterAll(async () => {
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  const askStream = (content: string) =>
    fetch(`${base}/api/chats/ask/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ content, scope: 'all' }),
    });

  async function collect(response: Response): Promise<StreamEvent[]> {
    const events: StreamEvent[] = [];
    for await (const message of readSse(response.body)) {
      events.push({ event: message.event, data: JSON.parse(message.data) });
    }
    return events;
  }

  it('diffuse la réponse puis l’enregistre', async () => {
    const response = await askStream("Comment calcule-t-on l'ouverture numérique ?");

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const events = await collect(response);
    const names = events.map(e => e.event);

    expect(names).toContain('status');
    expect(names).toContain('sources');
    expect(names).toContain('token');
    expect(names).toContain('done');
    expect(names).toContain('conversation');

    const done = events.find(e => e.event === 'done')!;
    expect(done.data.mode).toBe('mock');

    const early = events.find(e => e.event === 'conversation')!;
    expect(early.data.messageId).toBe('');

    const conversation = events.filter(e => e.event === 'conversation').at(-1)!;
    expect(conversation.data.conversationId).toBe(early.data.conversationId);
    expect(conversation.data.interrupted).toBe(false);
    expect(conversation.data.messageId).toBeTruthy();

    /* Le texte diffusé doit être exactement celui de l'historique */
    const streamed = events
      .filter(e => e.event === 'token')
      .map(e => e.data.text)
      .join('');

    const stored = await fetch(`${base}/api/chats/${conversation.data.conversationId}`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.json() as Promise<{ messages: Array<{ sender: string; content: string; mode?: string }> }>);

    const answer = stored.messages.at(-1)!;
    expect(answer.sender).toBe('assistant');
    expect(answer.content).toBe(streamed);
    expect(answer.mode).toBe('mock');
  });

  it('cite les passages qui ont servi à répondre', async () => {
    const events = await collect(await askStream("Comment calcule-t-on l'ouverture numérique ?"));
    const sources = events.find(e => e.event === 'sources')!.data.sources as Array<{ documentName: string; pageNumber: number }>;

    expect(sources.length).toBeGreaterThan(0);
    expect(sources[0].documentName).toBeTruthy();
    expect(sources[0].pageNumber).toBeGreaterThan(0);
  });

  it('refuse une question hors bornes', async () => {
    const response = await askStream('a');
    expect(response.status).toBe(400);
  });

  it('exige un jeton', async () => {
    const response = await fetch(`${base}/api/chats/ask/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'Une question valide ?' }),
    });
    expect(response.status).toBe(401);
  });
});
