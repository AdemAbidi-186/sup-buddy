import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createServer, Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';

const dataDir = mkdtempSync(join(tmpdir(), 'supbuddy-docs-'));
process.env.DATA_DIR = dataDir;
process.env.RAG_MODE = 'mock';

import { AppModule } from '../src/app.module';
import { DbService } from '../src/storage/db.service';

interface Doc {
  id: string;
  status: string;
  pageCount: number;
  note?: string;
  canResume: boolean;
  scan?: { read: number; total: number };
}

/* Faux service IA : chaque test choisit sa réponse à /documents/extract */
let reply: { status: number; body: unknown };
/* …et, pour /documents/ocr, une réponse par numéro de page (Ollama arrêté par défaut) */
type Reply = typeof reply;
const ollamaDown: Reply = { status: 503, body: { detail: "Ollama n'est pas lancé." } };
let scans: (page: number) => Reply | Promise<Reply> = () => ollamaDown;
let received: { url: string; body: Buffer } | undefined;
const aiService: Server = createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', (part: Buffer) => parts.push(part));
  req.on('end', async () => {
    const page = /^\/documents\/ocr\?page=(\d+)$/.exec(req.url!)?.[1];
    if (!page) received = { url: req.url!, body: Buffer.concat(parts) };
    const { status, body } = page ? await scans(+page) : reply;
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });
});

describe('import de cours', () => {
  let app: INestApplication;
  let auth: { Authorization: string };

  const start = async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    const login = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'demo@supbuddy.tn', password: 'demo1234' });
    auth = { Authorization: `Bearer ${login.body.token}` };
  };

  const upload = async (name: string, content: string | Buffer): Promise<Doc> =>
    (
      await request(app.getHttpServer())
        .post('/api/documents')
        .set(auth)
        .field('subject', 'Optique & optoélectronique')
        .attach('file', Buffer.from(content as string), name)
        .expect(201)
    ).body;

  const settled = async (id: string): Promise<Doc> => {
    for (let i = 0; i < 100; i++) {
      const docs = (await request(app.getHttpServer()).get('/api/documents').set(auth)).body as Doc[];
      const doc = docs.find(d => d.id === id)!;
      if (doc.status !== 'processing' && !doc.scan) return doc;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error('lecture jamais terminée');
  };

  beforeAll(async () => {
    await new Promise<void>(resolve => aiService.listen(0, '127.0.0.1', resolve));
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${(aiService.address() as AddressInfo).port}`;
    await start();
  });

  afterAll(async () => {
    await app.close();
    await new Promise(resolve => aiService.close(resolve));
    delete process.env.AI_SERVICE_URL;
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('lit un PDF, garde ses vraies pages et peut les citer', async () => {
    reply = {
      status: 200,
      body: { pageCount: 9, passages: [{ page: 7, text: 'Le zirconium stabilise le soliton.' }], scannedPages: [3] },
    };
    const uploaded = await upload('solitons.pdf', '%PDF-faux');
    expect(uploaded).toMatchObject({ status: 'processing' });
    expect(uploaded).not.toHaveProperty('storedFile');

    const doc = await settled(uploaded.id);
    expect(doc).toMatchObject({ status: 'indexed', pageCount: 9, note: "1 page scannée non lue : 3. Ollama n'est pas lancé.", canResume: true });
    expect(received!.url).toBe('/documents/extract?extension=.pdf');
    expect(received!.body.toString()).toBe('%PDF-faux');

    const chat = await request(app.getHttpServer()).post('/api/chats/ask').set(auth).send({ content: 'Que fait le zirconium ?', scope: 'all' });
    expect(chat.body.messages.at(-1).sources[0]).toMatchObject({ documentName: 'solitons.pdf', pageNumber: 7 });
  });

  describe('pages scannées', () => {
    const text = (page: number, content: string): Reply => ({ status: 200, body: { passages: [{ page, text: content }] } });
    const resume = (id: string, status = 200) => request(app.getHttpServer()).post(`/api/documents/${id}/retry`).set(auth).expect(status);
    const pagesOf = (id: string) => app.get(DbService).data.passages.filter(p => p.documentId === id).map(p => p.page);

    afterEach(() => {
      scans = () => ollamaDown;
    });

    it('sont lues en arrière-plan, sans retarder les autres, puis citées', async () => {
      reply = { status: 200, body: { pageCount: 3, passages: [{ page: 2, text: 'Page tapée.' }], scannedPages: [1, 3] } };
      let release = () => {};
      const gate = new Promise<void>(resolve => (release = resolve));
      scans = async page => {
        if (page === 3) await gate;
        return page === 1 ? text(1, 'Le tungstène manuscrit résiste.') : { status: 200, body: { passages: [] } };
      };
      const { id } = await upload('mixte.pdf', 'x');

      let doc: Doc;
      do {
        await new Promise(resolve => setTimeout(resolve, 20));
        doc = (await request(app.getHttpServer()).get('/api/documents').set(auth)).body.find((d: Doc) => d.id === id);
      } while (doc.scan?.read !== 1);
      expect(doc).toMatchObject({ status: 'indexed', scan: { read: 1, total: 2 }, canResume: false });
      await resume(id, 400);

      release();
      doc = await settled(id);
      expect(doc.note).toContain('2 pages scannées lues');
      expect(doc.canResume).toBe(false);
      expect(doc).not.toHaveProperty('unreadPages');
      expect(pagesOf(id)).toEqual([1, 2]);
      const chat = await request(app.getHttpServer()).post('/api/chats/ask').set(auth).send({ content: 'Que fait le tungstène ?', scope: 'all' });
      expect(chat.body.messages.at(-1).sources[0]).toMatchObject({ documentName: 'mixte.pdf', pageNumber: 1 });
    });

    it('attendent Ollama, puis reprennent où la lecture s’était arrêtée', async () => {
      reply = { status: 200, body: { pageCount: 3, passages: [], scannedPages: [1, 2, 3] } };
      scans = page => (page === 1 ? text(1, 'Première.') : ollamaDown);
      const { id } = await upload('coupure.pdf', 'x');
      expect(await settled(id)).toMatchObject({ status: 'indexed', canResume: true, note: "2 pages scannées non lues : 2, 3. Ollama n'est pas lancé." });

      const asked: number[] = [];
      scans = page => (asked.push(page), text(page, 'Suite.'));
      await resume(id);
      expect(await settled(id)).toMatchObject({ status: 'indexed', canResume: false });
      expect(asked).toEqual([2, 3]);
      expect(pagesOf(id)).toEqual([1, 2, 3]);
    });

    it('une page ratée n’empêche pas les suivantes', async () => {
      reply = { status: 200, body: { pageCount: 2, passages: [], scannedPages: [1, 2] } };
      scans = page => (page === 1 ? { status: 504, body: { detail: 'x' } } : text(2, 'Lisible.'));
      const doc = await settled((await upload('ratee.pdf', 'x')).id);
      expect(doc).toMatchObject({ status: 'indexed', canResume: true });
      expect(doc.note).toContain('1 page scannée non lue : 1.');
    });

    it('sans aucun texte lu, le cours est en erreur et non « indexé »', async () => {
      reply = { status: 200, body: { pageCount: 2, passages: [], scannedPages: [1, 2] } };
      expect(await settled((await upload('scan.pdf', 'x')).id)).toMatchObject({ status: 'error', canResume: true });
      scans = () => ({ status: 200, body: { passages: [] } });
      expect(await settled((await upload('vide.pdf', 'x')).id)).toMatchObject({ status: 'error', note: 'Aucun texte trouvé dans ce document.' });
    });

    it('un cours importé avant cette fonction peut être relu, sans perdre son texte si le service est arrêté', async () => {
      reply = { status: 200, body: { pageCount: 2, passages: [{ page: 1, text: 'Déjà lu.' }], scannedPages: [2] } };
      const { id } = await upload('ancien.pdf', 'x');
      await settled(id);
      const record = app.get(DbService).data.documents.find(d => d.id === id)!;
      delete record.scannedPages;
      delete record.unreadPages;
      record.note = '1 page scannée non lue : 2';

      const before = reply;
      reply = { status: 500, body: {} };
      await resume(id);
      expect(await settled(id)).toMatchObject({ status: 'indexed', canResume: true });
      expect(pagesOf(id)).toEqual([1]);

      reply = before;
      scans = page => text(page, 'Enfin lue.');
      await resume(id);
      expect(await settled(id)).toMatchObject({ status: 'indexed', canResume: false });
      expect(pagesOf(id)).toEqual([1, 2]);
    });
  });

  it("transmet l'explication du service, puis réussit après une nouvelle tentative", async () => {
    reply = { status: 422, body: { detail: 'Ce PDF est protégé par un mot de passe.' } };
    const { id } = await upload('protege.pdf', 'x');
    expect(await settled(id)).toMatchObject({ status: 'error', note: 'Ce PDF est protégé par un mot de passe.' });

    reply = { status: 200, body: { pageCount: 1, passages: [{ page: 1, text: 'Texte lisible.' }], scannedPages: [] } };
    await request(app.getHttpServer()).post(`/api/documents/${id}/retry`).set(auth).expect(200);
    const doc = await settled(id);
    expect(doc.status).toBe('indexed');
    expect(doc).not.toHaveProperty('note');

    await request(app.getHttpServer()).post(`/api/documents/${id}/retry`).set(auth).expect(400);
    await request(app.getHttpServer()).post(`/api/documents/${id}/retry`).expect(401);
  });

  it('lit les fichiers texte sans le service IA', async () => {
    received = undefined;
    const doc = await settled((await upload('notes.md', 'La dispersion modale élargit les impulsions.')).id);
    expect(doc).toMatchObject({ status: 'indexed', pageCount: 1 });
    expect(received).toBeUndefined();
  });

  it("reprend au démarrage une lecture coupée par l'arrêt de l'API", async () => {
    reply = { status: 200, body: { pageCount: 1, passages: [{ page: 1, text: 'Cours repris.' }], scannedPages: [] } };
    const { id } = await upload('coupe.pdf', 'x');
    await settled(id);
    await app.close();

    const file = join(dataDir, 'db.json');
    const db = JSON.parse(readFileSync(file, 'utf8'));
    db.documents.find((d: Doc) => d.id === id).status = 'processing';
    db.passages = db.passages.filter((p: { documentId: string }) => p.documentId !== id);
    writeFileSync(file, JSON.stringify(db));

    await start();
    expect(await settled(id)).toMatchObject({ status: 'indexed' });
  });
});
