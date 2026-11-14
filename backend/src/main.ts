import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { join } from 'path';

/* Variables d'environnement : backend/.env puis .env à la racine du dépôt (facultatifs) */
for (const file of ['.env', join('..', '.env')]) {
  try {
    process.loadEnvFile(file);
  } catch {
    /* fichier absent : on garde les valeurs par défaut */
  }
}

async function bootstrap() {
  /* Import après le chargement de .env : les modules lisent process.env à l'import */
  const { AppModule } = await import('./app.module');
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors({ origin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:4200' });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`API Sup'Buddy prête sur http://localhost:${port}/api`);
}
bootstrap();
