import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';

/* Chaque exécution part d'une base neuve (données de démonstration) dans un dossier temporaire */
const dataDir = mkdtempSync(join(tmpdir(), 'supbuddy-test-'));
process.env.DATA_DIR = dataDir;
process.env.RAG_MODE = 'mock';

import { AppModule } from '../src/app.module';

describe('API Sup’Buddy', () => {
  let app: INestApplication;
  let studentToken: string;
  let adminToken: string;

  const login = async (email: string, password: string) =>
    (await request(app.getHttpServer()).post('/api/auth/login').send({ email, password }).expect(200)).body.token as string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    studentToken = await login('demo@supbuddy.tn', 'demo1234');
    adminToken = await login('admin@supbuddy.tn', 'admin1234');
  });

  afterAll(async () => {
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  describe('authentification', () => {
    it('refuse un mauvais mot de passe sans révéler si le compte existe', async () => {
      const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'demo@supbuddy.tn', password: 'faux' }).expect(401);
      expect(res.body.message).toBe('E-mail ou mot de passe incorrect');
    });

    it("valide l'inscription et ne renvoie jamais le hash du mot de passe", async () => {
      await request(app.getHttpServer()).post('/api/auth/register').send({ fullName: 'A', email: 'pas-un-email', password: 'court' }).expect(400);

      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ fullName: 'Nouvel Étudiant', email: 'nouveau@supcom.tn', password: 'motdepasse1' })
        .expect(201);
      expect(res.body.token).toBeDefined();
      expect(res.body.user).not.toHaveProperty('passwordHash');

      await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ fullName: 'Doublon', email: 'nouveau@supcom.tn', password: 'motdepasse1' })
        .expect(409);
    });

    it('protège les routes privées et réserve /admin aux administrateurs', async () => {
      await request(app.getHttpServer()).get('/api/progress/stats').expect(401);
      await request(app.getHttpServer()).get('/api/admin/users').set('Authorization', `Bearer ${studentToken}`).expect(403);
      await request(app.getHttpServer()).get('/api/admin/users').set('Authorization', `Bearer ${adminToken}`).expect(200);
    });
  });

  describe('assistant', () => {
    it('répond en citant le document et la page', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/chats/ask')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ content: "Comment calcule-t-on l'ouverture numérique ?", scope: 'all' })
        .expect(200);
      const answer = res.body.messages.at(-1);
      expect(answer.sender).toBe('assistant');
      expect(answer.sources[0]).toMatchObject({ documentName: 'Partie_1_Introduction_generale.pdf', pageNumber: 12 });
    });

    it("n'expose pas les conversations d'un autre utilisateur", async () => {
      const mine = await request(app.getHttpServer()).get('/api/chats').set('Authorization', `Bearer ${studentToken}`).expect(200);
      await request(app.getHttpServer()).get(`/api/chats/${mine.body[0].id}`).set('Authorization', `Bearer ${adminToken}`).expect(404);
    });
  });

  describe('quiz', () => {
    it("n'envoie pas la bonne réponse avant que l'étudiant ait répondu", async () => {
      const auth = { Authorization: `Bearer ${studentToken}` };
      const quiz = await request(app.getHttpServer()).get('/api/study/quiz?count=1').set(auth).expect(200);
      expect(quiz.body[0]).not.toHaveProperty('correctAnswerIndex');

      const res = await request(app.getHttpServer())
        .post('/api/study/quiz/answer')
        .set(auth)
        .send({ questionId: quiz.body[0].id, answerIndex: 0 })
        .expect(200);
      expect(typeof res.body.correct).toBe('boolean');
      expect(res.body.explanation).toBeTruthy();
    });
  });

  describe('contact', () => {
    it('accepte un message valide sans être connecté', async () => {
      await request(app.getHttpServer())
        .post('/api/contact')
        .send({ name: 'Visiteur', email: 'visiteur@exemple.tn', subject: 'Suggestion', message: 'Un export PDF serait utile.' })
        .expect(201);
      const inbox = await request(app.getHttpServer()).get('/api/admin/contact-messages').set('Authorization', `Bearer ${adminToken}`);
      expect(inbox.body[0].name).toBe('Visiteur');
    });
  });
});
