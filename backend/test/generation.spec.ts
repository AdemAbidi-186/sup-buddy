import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'fs';
import { createServer, Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';

const dataDir = mkdtempSync(join(tmpdir(), 'supbuddy-gen-'));
process.env.DATA_DIR = dataDir;
process.env.RAG_MODE = 'mock';

import { AppModule } from '../src/app.module';
import { spread } from '../src/modules/study/generation.service';
import type { GenerateBody } from '../src/rag-client/rag-client.service';

const SUBJECT = 'Optique & optoélectronique';

/* Faux service IA : répond tout de suite, ou quand le test ouvre la porte */
let reply: (body: GenerateBody) => { status: number; body: unknown };
let gate: Promise<void> = Promise.resolve();
let received: GenerateBody | undefined;
const aiService: Server = createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', (part: Buffer) => parts.push(part));
  req.on('end', async () => {
    received = JSON.parse(Buffer.concat(parts).toString()) as GenerateBody;
    const answer = reply(received);
    await gate;
    res.writeHead(answer.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer.body));
  });
});

const oneQuestion = ({ passages: [p] }: GenerateBody) => ({
  status: 200,
  body: {
    questions: [
      {
        topic: 'Solitons',
        question: 'Que fait le zirconium ?',
        options: ['Il fond', 'Il stabilise le soliton', 'Il rouille', 'Il s’évapore'],
        correctAnswerIndex: 1,
        explanation: 'Il stabilise le soliton.',
        documentId: p.documentId,
        documentName: p.documentName,
        pageNumber: p.pageNumber,
      },
    ],
    cards: [],
  },
});

describe('génération d’exercices', () => {
  let app: INestApplication;
  let demo: { Authorization: string };
  let other: { Authorization: string };
  let admin: { Authorization: string };
  let documentId: string;

  const http = () => request(app.getHttpServer());
  const bearer = (res: request.Response) => ({ Authorization: `Bearer ${res.body.token}` });
  const login = async (email: string, password: string) => bearer(await http().post('/api/auth/login').send({ email, password }));

  const start = (body: object, auth = demo) =>
    http()
      .post('/api/study/generate')
      .set(auth)
      .send({ kind: 'quiz', count: 5, subject: SUBJECT, ...body });

  const finished = async (id: string) => {
    for (let i = 0; i < 100; i++) {
      const job = (await http().get(`/api/study/generate/${id}`).set(demo).expect(200)).body;
      if (job.status !== 'running') return job;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error('génération jamais terminée');
  };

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
    other = bearer(await http().post('/api/auth/register').send({ fullName: 'Autre Étudiant', email: 'autre@supbuddy.tn', password: 'motdepasse1' }));

    const upload = await http()
      .post('/api/documents')
      .set(demo)
      .field('subject', SUBJECT)
      .attach('file', Buffer.from('Le zirconium stabilise le soliton.'), 'solitons.md')
      .expect(201);
    documentId = upload.body.id;
    for (let i = 0; i < 100; i++) {
      const docs = (await http().get('/api/documents').set(demo)).body as Array<{ id: string; status: string }>;
      if (docs.find(d => d.id === documentId)!.status === 'indexed') break;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  });

  afterAll(async () => {
    await app.close();
    await new Promise(resolve => aiService.close(resolve));
    delete process.env.AI_SERVICE_URL;
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('enregistre des questions citant la vraie page, sans révéler la réponse', async () => {
    reply = oneQuestion;
    const job = await finished((await start({ documentId }).expect(202)).body.id);
    expect(job).toMatchObject({ status: 'done', questions: [{ topic: 'Solitons', subject: SUBJECT, sourceDoc: 'solitons.md', sourcePage: 1 }] });
    expect(JSON.stringify(job)).not.toContain('correctAnswerIndex');
    expect(JSON.stringify(job)).not.toContain('explanation');
    expect(received!.passages).toEqual([{ documentId, documentName: 'solitons.md', pageNumber: 1, text: 'Le zirconium stabilise le soliton.' }]);

    /* Elle sert aussi aux quiz et aux examens suivants */
    const exam = await http().get('/api/study/exam').query({ subject: SUBJECT, count: 20 }).set(demo);
    expect(exam.body.questions.map((q: { id: string }) => q.id)).toContain(job.questions[0].id);

    /* La question suivante ne doit pas la répéter */
    await finished((await start({})).body.id);
    expect(received!.avoid).toContain('Que fait le zirconium ?');
    expect(received!.knownTopics).toContain('Solitons');
  });

  it('seuls son auteur et l’administration peuvent retirer une question générée', async () => {
    reply = oneQuestion;
    const create = async () => (await finished((await start({ documentId })).body.id)).questions[0].id as string;
    const answer = (questionId: string, auth: typeof demo) => http().post('/api/study/quiz/answer').set(auth).send({ questionId, answerIndex: 1 });

    const id = await create();
    expect((await answer(id, demo)).body).toMatchObject({ correct: true, removable: true });
    expect((await answer(id, other)).body.removable).toBe(false);
    await http().delete(`/api/study/quiz/${id}`).set(other).expect(403);
    await http().delete(`/api/study/quiz/${id}`).set(demo).expect(204);
    await answer(id, demo).expect(404);

    await http().delete(`/api/study/quiz/${await create()}`).set(admin).expect(204);

    /* Les questions de départ ne sont à personne */
    const [seed] = (await http().get('/api/study/quiz').query({ subject: 'Physique' }).set(demo)).body;
    if (seed) await http().delete(`/api/study/quiz/${seed.id}`).set(admin).expect(403);
  });

  it('ajoute les flashcards générées aux révisions du jour', async () => {
    reply = ({ passages: [p] }) => ({
      status: 200,
      body: { questions: [], cards: [{ front: 'Rôle du zirconium ?', back: 'Stabiliser.', documentId: p.documentId, documentName: p.documentName, pageNumber: p.pageNumber }] },
    });
    const job = await finished((await start({ kind: 'flashcards', documentId })).body.id);
    expect(job.cards[0]).not.toHaveProperty('userId');
    const due = (await http().get('/api/study/flashcards?due=true').set(demo)).body;
    expect(due).toContainEqual(expect.objectContaining({ front: 'Rôle du zirconium ?', sourceDoc: 'solitons.md', sourcePage: 1 }));
    expect((await http().get('/api/study/flashcards').set(other)).body).not.toContainEqual(expect.objectContaining({ front: 'Rôle du zirconium ?' }));
  });

  it('une seule génération à la fois, visible de son auteur seulement', async () => {
    reply = oneQuestion;
    let open!: () => void;
    gate = new Promise(resolve => (open = resolve));
    const { id } = (await start({ documentId }).expect(202)).body;
    await start({ documentId }).expect(409);
    await http().get(`/api/study/generate/${id}`).set(other).expect(404);
    open();
    gate = Promise.resolve();
    await finished(id);
  });

  it('transmet l’explication du service IA et n’enregistre rien', async () => {
    reply = () => ({ status: 503, body: { detail: "Ollama n'est pas démarré." } });
    const job = await finished((await start({ documentId })).body.id);
    expect(job).toMatchObject({ status: 'error', message: "Ollama n'est pas démarré.", questions: [] });
  });

  it('refuse une sélection vide ou une demande invalide', async () => {
    expect((await start({ subject: 'Matière inconnue' }).expect(400)).body.message).toContain('Aucun cours lu');
    expect((await start({ documentId, topic: 'xylophone' }).expect(400)).body.message).toContain('xylophone');
    await start({ count: 50 }).expect(400);
    await http().post('/api/study/generate').send({}).expect(401);
  });

  it('supprimer un cours retire ses questions', async () => {
    reply = oneQuestion;
    const { questions } = await finished((await start({ documentId })).body.id);
    await http().delete(`/api/documents/${documentId}`).set(admin).expect(204);
    await http().post('/api/study/quiz/answer').set(demo).send({ questionId: questions[0].id, answerIndex: 1 }).expect(404);
  });
});

describe('spread', () => {
  const items = Array.from({ length: 100 }, (_, i) => i);

  it('couvre tout le cours dans chaque lot de 6, sans doublon', () => {
    const picked = spread(items, 18);
    expect(new Set(picked).size).toBe(18);
    for (const lot of [picked.slice(0, 6), picked.slice(6, 12), picked.slice(12)]) {
      expect(Math.min(...lot)).toBeLessThan(25);
      expect(Math.max(...lot)).toBeGreaterThan(75);
    }
  });

  it('ne prend jamais deux fois le même passage, même au bord de deux tranches', () => {
    for (const length of [19, 20, 35, 100]) {
      let i = 0;
      const edges = () => (i++ % 2 ? 0 : 0.999);
      const picked = spread(Array.from({ length }, (_, n) => n), 18, edges);
      expect(new Set(picked).size).toBe(18);
    }
  });

  it('rend tout quand le cours est court', () => {
    expect(spread([1, 2, 3], 18).sort()).toEqual([1, 2, 3]);
    expect(spread([], 18)).toEqual([]);
  });
});
