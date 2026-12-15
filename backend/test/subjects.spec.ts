import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { createServer, IncomingHttpHeaders, Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';

const dataDir = mkdtempSync(join(tmpdir(), 'supbuddy-subjects-'));
process.env.DATA_DIR = dataDir;
process.env.RAG_MODE = 'mock';

import { AppModule } from '../src/app.module';
import { subjectKey } from '../src/modules/subjects/subjects.service';
import { DbService } from '../src/storage/db.service';

type Reply = { status: number; body: unknown };
const DOWN: Reply = { status: 503, body: { detail: 'Ollama arrêté' } };

/* Faux service IA : une réponse par route */
const replies: Record<string, (body: string) => Reply | Promise<Reply>> = {};
let received: Array<{ path: string; headers: IncomingHttpHeaders }> = [];
const aiService: Server = createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', (part: Buffer) => parts.push(part));
  req.on('end', async () => {
    const path = req.url!.split('?')[0];
    received.push({ path, headers: req.headers });
    const { status, body } = await (replies[path] ?? (() => DOWN))(Buffer.concat(parts).toString());
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });
});

describe('matières et réglages de l’IA', () => {
  let app: INestApplication;
  let student: { Authorization: string };
  let other: { Authorization: string };
  let admin: { Authorization: string };
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  const start = async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  };

  beforeAll(async () => {
    await new Promise<void>(resolve => aiService.listen(0, '127.0.0.1', resolve));
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${(aiService.address() as AddressInfo).port}`;
    await start();
    const login = async (email: string, password: string) => bearer((await http().post('/api/auth/login').send({ email, password })).body.token);
    student = await login('demo@supbuddy.tn', 'demo1234');
    admin = await login('admin@supbuddy.tn', 'admin1234');
    other = bearer((await http().post('/api/auth/register').send({ fullName: 'Autre', email: 'autre@supcom.tn', password: 'motdepasse1' })).body.token);
  });

  afterAll(async () => {
    await app.close();
    await new Promise(resolve => aiService.close(resolve));
    delete process.env.AI_SERVICE_URL;
    rmSync(dataDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    received = [];
    for (const path of Object.keys(replies)) delete replies[path];
  });

  const upload = (name: string, content: string, fields: Record<string, string> = {}) => {
    let req = http().post('/api/documents').set(student);
    for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
    return req.attach('file', Buffer.from(content), name);
  };
  const names = async () => ((await http().get('/api/subjects')).body as Array<{ name: string }>).map(s => s.name);
  const settled = async (id: string) => {
    for (let i = 0; i < 100; i++) {
      const doc = (await http().get('/api/documents').set(student)).body.find((d: { id: string }) => d.id === id);
      if (doc.status !== 'processing' && doc.sorting !== 'running') return doc;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error('classement jamais terminé');
  };

  it('reconnaît une même matière malgré accents, pluriels et majuscules', () => {
    expect(subjectKey('Réseaux Cellulaires')).toBe(subjectKey('reseau cellulaire'));
    expect(subjectKey('Finance d’entreprise')).toBe(subjectKey("Finance d'entreprise"));
    expect(subjectKey('Optique')).not.toBe(subjectKey('Optique quantique'));
  });

  it('un étudiant crée une matière en important, sans doublon', async () => {
    const doc = (await upload('td.md', 'Estimateur.', { newSubject: 'Estimation  statistique' }).expect(201)).body;
    expect(doc.subject).toBe('Estimation statistique');
    expect(doc).not.toHaveProperty('sorting');
    expect((await upload('td2.md', 'Biais.', { newSubject: 'estimations Statistiques' }).expect(201)).body.subject).toBe('Estimation statistique');
    expect((await names()).filter(n => n.startsWith('Estimation'))).toHaveLength(1);

    await upload('x.md', 'x', { newSubject: 'À classer' }).expect(400);
    await upload('x.md', 'x', { subject: 'Inconnue' }).expect(400);
    /* Un fichier refusé ne laisse pas de matière vide */
    await upload('x.exe', 'x', { newSubject: 'Fantôme' }).expect(400);
    expect(await names()).not.toContain('Fantôme');
    /* La liste elle-même reste à l'administration */
    await http().post('/api/subjects').set(student).send({ name: 'Physique' }).expect(403);
  });

  it("range un cours dans la matière que l'IA reconnaît ou propose", async () => {
    let asked: { title: string; text: string; subjects: Array<{ name: string }> } | undefined;
    replies['/documents/classify'] = body => ((asked = JSON.parse(body)), { status: 200, body: { subject: 'Optique et optoélectroniques' } });
    let doc = (await upload('laser.md', 'La cavité du laser.').expect(201)).body;
    expect(doc).toMatchObject({ subject: 'À classer', sorting: expect.any(String) });
    expect(await settled(doc.id)).toMatchObject({ subject: 'Optique & optoélectronique', sorting: 'auto' });
    expect(asked).toMatchObject({ title: 'laser.md', text: 'La cavité du laser.' });
    expect(asked!.subjects.map(s => s.name)).toContain('Optique & optoélectronique');

    replies['/documents/classify'] = () => ({ status: 200, body: { subject: 'Théorie des jeux' } });
    doc = await settled((await upload('nash.md', 'Équilibre de Nash.').expect(201)).body.id);
    expect(doc).toMatchObject({ subject: 'Théorie des jeux', sorting: 'auto' });
    expect(await names()).toContain('Théorie des jeux');

    /* Corrigée par l'étudiant : la matière proposée, désormais vide, disparaît ; les exercices suivent */
    app.get(DbService).data.quizQuestions.push({
      id: 'q-nash', subject: 'Théorie des jeux', topic: 'Nash', question: '?', options: ['a', 'b', 'c', 'd'],
      correctAnswerIndex: 0, explanation: '.', sourceDoc: 'nash.md', sourcePage: 1, documentId: doc.id,
    });
    await http().patch(`/api/documents/${doc.id}`).set(other).send({ newSubject: 'Économie' }).expect(403);
    const moved = await http().patch(`/api/documents/${doc.id}`).set(student).send({ newSubject: 'Économie' }).expect(200);
    expect(moved.body.subject).toBe('Économie');
    expect(moved.body).not.toHaveProperty('sorting');
    expect(await names()).not.toContain('Théorie des jeux');
    expect(app.get(DbService).data.quizQuestions.find(q => q.id === 'q-nash')!.subject).toBe('Économie');
    await http().patch(`/api/documents/${doc.id}`).set(admin).send({ subject: 'Réseaux cellulaires' }).expect(200);
    await http().patch(`/api/documents/${doc.id}`).set(admin).send({}).expect(400);
    /* Choisie par quelqu'un : elle reste, même vide */
    expect(await names()).toContain('Économie');
  });

  it("sans l'IA, compare aux autres cours et n'invente rien", async () => {
    const text = 'Le guidage de la lumière dans le cœur d’une fibre monomode : réflexion totale, gaine, atténuation, dispersion chromatique.';
    expect(await settled((await upload('fibres.md', text).expect(201)).body.id)).toMatchObject({ subject: 'Optique & optoélectronique', sorting: 'auto' });
    const before = await names();
    const { id } = (await upload('recette.md', 'Battre les œufs, ajouter la farine et le sucre, cuire trente minutes.').expect(201)).body;
    expect(await settled(id)).toMatchObject({ status: 'indexed', subject: 'À classer', sorting: 'pending' });
    expect(await names()).toEqual(before);

    /* Nouvel essai au démarrage suivant */
    replies['/documents/classify'] = () => ({ status: 200, body: { subject: 'Cuisine' } });
    await app.close();
    await start();
    expect(await settled(id)).toMatchObject({ subject: 'Cuisine', sorting: 'auto' });
  });

  it('un choix fait pendant la recherche l’emporte', async () => {
    let release = () => {};
    const gate = new Promise<void>(resolve => (release = resolve));
    replies['/documents/classify'] = async () => (await gate, { status: 200, body: { subject: 'Trop tard' } });
    const { id } = (await upload('lent.md', 'Texte.').expect(201)).body;
    await http().patch(`/api/documents/${id}`).set(student).send({ subject: 'Réseaux cellulaires' }).expect(200);
    release();
    expect((await settled(id)).subject).toBe('Réseaux cellulaires');
    expect(await names()).not.toContain('Trop tard');
  });

  it("classe un scan dès que l'IA en a lu assez", async () => {
    replies['/documents/extract'] = () => ({ status: 200, body: { pageCount: 2, passages: [], scannedPages: [1, 2] } });
    replies['/documents/ocr'] = () => ({ status: 200, body: { passages: [{ page: 1, text: 'Bilan fonctionnel. '.repeat(30) }] } });
    let title = '';
    replies['/documents/classify'] = body => ((title = JSON.parse(body).text), { status: 200, body: { subject: 'Finance d’entreprise' } });
    expect(await settled((await upload('scan.pdf', 'x').expect(201)).body.id)).toMatchObject({ subject: 'Finance d’entreprise' });
    expect(title).toContain('Bilan fonctionnel');
    expect(received.filter(r => r.path === '/documents/classify')).toHaveLength(1);
  });

  it("l'administration renomme une matière, ou en fusionne deux", async () => {
    const list = (await http().get('/api/subjects')).body as Array<{ id: string; name: string; documentCount: number }>;
    const { id, documentCount } = list.find(s => s.name === 'Estimation statistique')!;
    await http().patch(`/api/subjects/${id}`).set(student).send({ name: 'Statistique' }).expect(403);
    expect((await http().patch(`/api/subjects/${id}`).set(admin).send({ name: 'Statistique' }).expect(200)).body).toMatchObject({ name: 'Statistique', documentCount });

    const target = list.find(s => s.name === 'Ingénierie des données')!;
    const merged = await http().patch(`/api/subjects/${id}`).set(admin).send({ name: 'ingenierie des donnees' }).expect(200);
    expect(merged.body).toMatchObject({ id: target.id, name: target.name, documentCount: target.documentCount + documentCount });
    expect(await names()).not.toContain('Statistique');
  });

  describe('clé API', () => {
    const KEY = 'cle-de-test-1234';
    const file = join(dataDir, 'ai-settings.json');

    it('est réservée à l’administration, vérifiée avant d’être gardée, et jamais renvoyée', async () => {
      await http().get('/api/admin/ai').set(student).expect(403);
      await http().put('/api/admin/ai').set(student).send({ provider: 'openai', apiKey: KEY, model: 'm' }).expect(403);
      expect((await http().get('/api/admin/ai').set(admin)).body).toMatchObject({ provider: 'local', keyHint: '' });

      replies['/llm/check'] = () => ({ status: 422, body: { detail: 'Le fournisseur d’IA refuse la clé API.' } });
      const refused = await http().put('/api/admin/ai').set(admin).send({ provider: 'openai', apiKey: KEY, model: 'm' }).expect(400);
      expect(refused.body.message).toContain('refuse la clé');
      expect(existsSync(file)).toBe(false);
      await http().put('/api/admin/ai').set(admin).send({ provider: 'http://pirate.tn', apiKey: KEY, model: 'm' }).expect(400);

      replies['/llm/models'] = () => ({ status: 200, body: { models: ['m'] } });
      expect((await http().post('/api/admin/ai/models').set(admin).send({ provider: 'openai', apiKey: KEY }).expect(200)).body).toEqual({ models: ['m'] });

      replies['/llm/check'] = () => ({ status: 200, body: { vision: true } });
      const saved = await http().put('/api/admin/ai').set(admin).send({ provider: 'openai', apiKey: KEY, model: 'm' }).expect(200);
      expect(saved.body).toMatchObject({ provider: 'openai', model: 'm', keyHint: '…1234' });
      expect(saved.text).not.toContain(KEY);
      expect((await http().get('/api/admin/ai').set(admin)).text).not.toContain(KEY);
      expect(readFileSync(join(dataDir, 'db.json'), 'utf8')).not.toContain(KEY);
    });

    it('active la rédaction, accompagne chaque appel et survit à un redémarrage', async () => {
      await app.close();
      await start();
      expect((await http().get('/api/admin/status').set(admin)).body.ragMode).toBe('live');
      received = [];
      replies['/ask'] = () => ({ status: 200, body: { content: 'Réponse en ligne.', sources: [], mode: 'live' } });
      await http().post('/api/chats/ask').set(student).send({ content: 'Que fait le laser ?', scope: 'all' });
      expect(received.find(r => r.path === '/ask')!.headers).toMatchObject({
        'x-llm-url': 'https://api.openai.com/v1', 'x-llm-key': KEY, 'x-llm-model': 'm',
      });
    });

    it('n’est jamais envoyée à un autre fournisseur, et s’efface au retour au modèle local', async () => {
      await http().put('/api/admin/ai').set(admin).send({ provider: 'groq', model: 'm' }).expect(400);
      replies['/llm/check'] = () => ({ status: 200, body: { vision: false } });
      expect((await http().put('/api/admin/ai').set(admin).send({ provider: 'openai', model: 'autre' }).expect(200)).body).toMatchObject({ model: 'autre', vision: false });

      expect((await http().delete('/api/admin/ai').set(admin).expect(200)).body.provider).toBe('local');
      expect(existsSync(file)).toBe(false);
      expect((await http().get('/api/admin/status').set(admin)).body.ragMode).toBe('mock');
    });
  });
});
