import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'fs';
import { createServer, Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';

const dataDir = mkdtempSync(join(tmpdir(), 'supbuddy-assistant-'));
process.env.DATA_DIR = dataDir;
process.env.RAG_MODE = 'live';

import { AppModule } from '../src/app.module';
import type { RagAskBody } from '../src/rag-client/rag-events';
import { smallTalk } from '../src/rag-client/small-talk';

/* Plus petit JPEG lisible : l'API vérifie la signature du fichier */
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]).toString('base64')}`;

/* Faux service IA : /ask répond selon `answer`, /python/* selon `run` et `fix` */
const asked: RagAskBody[] = [];
const paths: string[] = [];
let answer: object = { content: 'Réponse.', sources: [], mode: 'live' };
let run: object = { ok: true, output: '10\n', error: '', timedOut: false, ms: 120, figures: [Buffer.from('png').toString('base64')] };
const aiService: Server = createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', (part: Buffer) => parts.push(part));
  req.on('end', () => {
    paths.push(req.url ?? '');
    const body = parts.length ? JSON.parse(Buffer.concat(parts).toString()) : {};
    const reply =
      req.url === '/ask' ? (asked.push(body as RagAskBody), answer)
      : req.url === '/python/run' ? run
      : req.url === '/python/fix' ? { code: 'print(1 / 1)' }
      : req.url === '/llm/local-models' ? { models: ['qwen35-9b-32k', 'gemma3:4b'] }
      : {};
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(reply));
  });
});

describe('assistant façon ASK', () => {
  let app: INestApplication;
  let demo: { Authorization: string };
  let admin: { Authorization: string };

  const http = () => request(app.getHttpServer());
  const bearer = (res: request.Response) => ({ Authorization: `Bearer ${res.body.token}` });
  const login = async (email: string, password: string) => bearer(await http().post('/api/auth/login').send({ email, password }));
  const ask = (content: string, auth = demo, extra: object = {}) => http().post('/api/chats/ask').set(auth).send({ content, ...extra });

  beforeAll(async () => {
    await new Promise<void>(resolve => aiService.listen(0, '127.0.0.1', resolve));
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${(aiService.address() as AddressInfo).port}`;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    demo = await login('demo@supbuddy.tn', 'demo1234');
    admin = await login('admin@supbuddy.tn', 'admin1234');
  });

  afterAll(async () => {
    await app.close();
    await new Promise(resolve => aiService.close(resolve));
    delete process.env.AI_SERVICE_URL;
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('reconnaît les salutations, pas les questions', () => {
    expect(smallTalk('Bonjour !')).toMatch(/^Bonjour/);
    expect(smallTalk('merci beaucoup')).toMatch(/plaisir/);
    expect(smallTalk('Ça va ?')).toBeDefined();
    expect(smallTalk('aslema')).toBeDefined();
    expect(smallTalk('Bonjour, comment vas-tu ?')).toMatch(/Très bien/);
    expect(smallTalk('bonjour, qu’est-ce qu’une APD ?')).toBeUndefined();
  });

  it('répond à « bonjour » sans chercher ni appeler le modèle', async () => {
    const before = asked.length;
    const res = await ask('bonjour').expect(200);
    const reply = res.body.messages.at(-1);
    expect(reply.content).toMatch(/^Bonjour/);
    expect(reply.kind).toBe('chat');
    expect(reply.sources).toEqual([]);
    expect(asked.length).toBe(before);
  });

  it('envoie les réglages avec chaque question, et le code Python seulement pour un administrateur', async () => {
    await ask('Qu’est-ce qu’une photodiode ?').expect(200);
    expect(asked.at(-1)!.options).toEqual({ generalKnowledge: true, webSearch: true, thinking: false, rewriteFollowUps: true, python: false });

    await http().put('/api/admin/assistant').set(admin).send({ python: true, webSearch: false, localModel: 'gemma3:4b' }).expect(200);
    await ask('Calcule 2 puissance 10', admin).expect(200);
    expect(asked.at(-1)!.options).toMatchObject({ python: true, webSearch: false });
    await ask('Calcule 2 puissance 10', demo).expect(200);
    expect(asked.at(-1)!.options.python).toBe(false);
  });

  it('réserve les réglages aux administrateurs et valide les valeurs', async () => {
    await http().get('/api/admin/assistant').set(demo).expect(403);
    const view = (await http().get('/api/admin/assistant').set(admin).expect(200)).body;
    expect(view.localModels).toEqual(['qwen35-9b-32k', 'gemma3:4b']);
    expect(view.settings).toMatchObject({ localModel: 'gemma3:4b', keepAlive: '30m', pythonTimeout: 30, generalKnowledge: true });
    await http().put('/api/admin/assistant').set(admin).send({ keepAlive: 'toujours' }).expect(400);
    await http().put('/api/admin/assistant').set(admin).send({ pythonTimeout: 9999 }).expect(400);
    await http().put('/api/admin/assistant').set(admin).send({ localModel: 'a b' }).expect(400);
    expect(existsSync(join(dataDir, 'assistant-settings.json'))).toBe(true);
  });

  it('garde l’origine d’une réponse hors cours et ses sites', async () => {
    answer = { content: 'Canberra.', sources: [], mode: 'live', kind: 'web', web: [{ title: 'Wikipédia', url: 'https://fr.wikipedia.org/wiki/Canberra' }] };
    const reply = (await ask('Capitale de l’Australie ?').expect(200)).body.messages.at(-1);
    expect(reply.kind).toBe('web');
    expect(reply.web).toEqual([{ title: 'Wikipédia', url: 'https://fr.wikipedia.org/wiki/Canberra' }]);
    answer = { content: 'Réponse.', sources: [], mode: 'live' };
  });

  it('joint une image à la question, visible seulement par son auteur', async () => {
    const conversation = (await ask('Que montre cette figure ?', demo, { images: [JPEG] }).expect(200)).body;
    expect(asked.at(-1)!.images).toEqual([JPEG.split(',')[1]]);
    const [name] = conversation.messages.at(-2).images;
    await http().get(`/api/chats/${conversation.id}/images/${name}`).set(demo).expect(200);
    await http().get(`/api/chats/${conversation.id}/images/${name}`).set(admin).expect(404);
    await http().get(`/api/chats/${conversation.id}/images/..%2F..%2Fdb.json`).set(demo).expect(404);

    await ask('Une image ?', demo, { images: ['data:image/png;base64,iVBORw0KGgo='] }).expect(400);
    await ask('Une image ?', demo, { images: [`data:image/jpeg;base64,${Buffer.from('pas une image').toString('base64')}`] }).expect(400);

    await http().delete(`/api/chats/${conversation.id}`).set(demo).expect(204);
    expect(readdirSync(join(dataDir, 'chat-images'))).toEqual([]);
  });

  it('exécute le code d’une réponse pour un administrateur seulement, puis propose une correction', async () => {
    answer = { content: 'Voici :\n\n```python\nprint(sum(range(5)))\n```', sources: [], mode: 'live' };
    const conversation = (await ask('Somme de 0 à 4 en Python', admin).expect(200)).body;
    const message = conversation.messages.at(-1);
    const url = `/api/chats/${conversation.id}/messages/${message.id}`;

    expect((await http().get('/api/chats/features').set(admin).expect(200)).body).toMatchObject({ python: true });
    expect((await http().get('/api/chats/features').set(demo).expect(200)).body).toMatchObject({ python: false });
    await http().post(`${url}/run`).set(demo).send({ block: 0 }).expect(403);
    await http().post(`${url}/run`).set(admin).send({ block: 1 }).expect(404);

    const done = (await http().post(`${url}/run`).set(admin).send({ block: 0 }).expect(200)).body;
    expect(done.content).toContain('Exécution réussie');
    expect(done.content).toContain('10');
    expect(done.images).toHaveLength(1);
    expect(done.run).toMatchObject({ ok: true, source: message.id, block: 0 });

    run = { ok: false, output: '', error: 'ZeroDivisionError: division by zero', timedOut: false, ms: 80, figures: [] };
    const failed = (await http().post(`${url}/run`).set(admin).send({ block: 0 }).expect(200)).body;
    expect(failed.content).toContain('ZeroDivisionError');
    await http().post(`/api/chats/${conversation.id}/messages/${done.id}/fix`).set(admin).expect(404);
    const fixed = (await http().post(`/api/chats/${conversation.id}/messages/${failed.id}/fix`).set(admin).expect(200)).body;
    expect(fixed.content).toContain('```python\nprint(1 / 1)\n```');

    await http().put('/api/admin/assistant').set(admin).send({ python: false }).expect(200);
    await http().post(`${url}/run`).set(admin).send({ block: 0 }).expect(403);
    answer = { content: 'Réponse.', sources: [], mode: 'live' };
  });
});
