import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';

const dataDir = mkdtempSync(join(tmpdir(), 'supbuddy-account-'));
process.env.DATA_DIR = dataDir;
process.env.RAG_MODE = 'mock';

import { AppModule } from '../src/app.module';

describe('profil et visionneuse', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const login = async (email: string, password: string) => bearer((await http().post('/api/auth/login').send({ email, password })).body.token);
  const register = async (email: string) =>
    bearer((await http().post('/api/auth/register').send({ fullName: 'Sana Test', email, password: 'motdepasse1' }).expect(201)).body.token);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('change le mot de passe et ferme les autres sessions', async () => {
    const old = await register('sana@supcom.tn');
    const change = (body: object) => http().post('/api/auth/password').set(old).send(body);

    /* 400 et non 401, qui déconnecterait le site */
    await change({ currentPassword: 'faux', newPassword: 'nouveau123' }).expect(400);
    await change({ currentPassword: 'motdepasse1', newPassword: 'court1' }).expect(400);

    /* Les jetons sont datés à la seconde */
    await new Promise(resolve => setTimeout(resolve, 1100));
    const { body } = await change({ currentPassword: 'motdepasse1', newPassword: 'nouveau123' }).expect(200);
    expect(body.user).not.toHaveProperty('passwordHash');
    expect(body.user).not.toHaveProperty('sessionsValidFrom');

    await http().get('/api/users/me').set(old).expect(401);
    await http().get('/api/users/me').set(bearer(body.token)).expect(200);
    await http().post('/api/auth/login').send({ email: 'sana@supcom.tn', password: 'motdepasse1' }).expect(401);
    await http().post('/api/auth/login').send({ email: 'sana@supcom.tn', password: 'nouveau123' }).expect(200);
  });

  it('bloque après cinq mauvais mots de passe, sans gêner les autres comptes', async () => {
    await register('bloquee@supcom.tn');
    const attempt = (password: string, email = 'bloquee@supcom.tn') => http().post('/api/auth/login').send({ email, password });

    /* Une réussite remet le compteur à zéro */
    for (let i = 0; i < 4; i++) await attempt('faux').expect(401);
    await attempt('motdepasse1').expect(200);

    const together = await Promise.all(Array.from({ length: 7 }, () => attempt('faux')));
    expect(together.filter(r => r.status === 401)).toHaveLength(5);
    const blocked = await attempt('motdepasse1', 'Bloquee@supcom.tn').expect(429);
    expect(blocked.body.message).toBe("Trop d'essais. Réessayez dans 15 minutes.");

    await attempt('demo1234', 'demo@supbuddy.tn').expect(200);
  });

  it('limite aussi les essais du mot de passe actuel', async () => {
    const auth = await register('curieuse@supcom.tn');
    const remove = (password: string) => http().delete('/api/auth/account').set(auth).send({ password });
    for (let i = 0; i < 5; i++) await remove('faux').expect(400);
    await remove('motdepasse1').expect(429);
  });

  it('supprime un compte avec son mot de passe, et son jeton ne vaut plus rien', async () => {
    const auth = await register('partante@supcom.tn');
    await http().delete('/api/auth/account').set(auth).send({ password: 'faux' }).expect(400);
    await http().delete('/api/auth/account').set(auth).send({ password: 'motdepasse1' }).expect(204);
    await http().get('/api/documents').set(auth).expect(401);
    await http().post('/api/auth/login').send({ email: 'partante@supcom.tn', password: 'motdepasse1' }).expect(401);
  });

  it('refuse de supprimer un administrateur', async () => {
    const admin = await login('admin@supbuddy.tn', 'admin1234');
    await http().delete('/api/auth/account').set(admin).send({ password: 'admin1234' }).expect(400);
  });

  it('applique tout de suite un changement de rôle', async () => {
    const admin = await login('admin@supbuddy.tn', 'admin1234');
    const auth = await register('promue@supcom.tn');
    await http().get('/api/admin/users').set(auth).expect(403);
    const users = (await http().get('/api/admin/users').set(admin)).body as Array<{ id: string; email: string }>;
    await http().patch(`/api/admin/users/${users.find(u => u.email === 'promue@supcom.tn')!.id}`).set(admin).send({ role: 'admin' }).expect(200);
    await http().get('/api/admin/users').set(auth).expect(200);
  });

  it('donne le fichier importé et le texte de ses pages', async () => {
    const auth = await login('demo@supbuddy.tn', 'demo1234');
    const { id } = (
      await http().post('/api/documents').set(auth).field('subject', 'Optique & optoélectronique').attach('file', Buffer.from('Le zirconium stabilise le soliton.'), 'été.txt').expect(201)
    ).body;
    for (let i = 0; i < 100; i++) {
      const docs = (await http().get('/api/documents').set(auth)).body as Array<{ id: string; status: string }>;
      if (docs.find(d => d.id === id)?.status !== 'processing') break;
      await new Promise(resolve => setTimeout(resolve, 20));
    }

    const page = await http().get(`/api/documents/${id}/pages/1`).set(auth).expect(200);
    expect(page.body).toMatchObject({ documentId: id, page: 1, text: 'Le zirconium stabilise le soliton.', hasFile: true, isPdf: false });
    expect(page.body).not.toHaveProperty('storedFile');

    const file = await http().get(`/api/documents/${id}/file`).set(auth).expect(200);
    expect(file.headers['content-type']).toBe('application/octet-stream');
    expect(file.headers['content-disposition']).toMatch(/^attachment/);
    expect((file.body as Buffer).toString()).toBe('Le zirconium stabilise le soliton.');

    await http().get(`/api/documents/${id}/file`).expect(401);
    await http().get('/api/documents/inconnu/pages/1').set(auth).expect(404);
    await http().get(`/api/documents/${id}/pages/abc`).set(auth).expect(400);
  });

  it('montre le texte d’un cours de démonstration, qui n’a pas de fichier', async () => {
    const auth = await login('demo@supbuddy.tn', 'demo1234');
    /* Les flashcards de départ ne connaissent que le titre du cours : l'API retrouve lequel ouvrir */
    const questions = (await http().get('/api/study/flashcards').set(auth)).body as Array<{ sourceDoc?: string; documentId?: string }>;
    for (const q of questions.filter(c => c.sourceDoc)) expect(q.documentId).toBeDefined();

    const [doc] = (await http().get('/api/documents').set(auth)).body.filter((d: { title: string }) => d.title !== 'été.txt') as Array<{ id: string }>;
    expect((await http().get(`/api/documents/${doc.id}/pages/1`).set(auth).expect(200)).body).toMatchObject({ hasFile: false, isPdf: false });
    await http().get(`/api/documents/${doc.id}/file`).set(auth).expect(404);
  });
});
