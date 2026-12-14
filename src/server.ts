import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { join } from 'node:path';

const browserDistFolder = join(import.meta.dirname, '../browser');

/* Cible de l'API : http(s)://hôte[:port][/préfixe] */
const apiTarget = new URL(process.env['API_URL'] || 'http://localhost:3000');
const apiPort = Number(apiTarget.port) || (apiTarget.protocol === 'https:' ? 443 : 80);
const apiBasePath = apiTarget.pathname.replace(/\/$/, '');
const apiRequest = apiTarget.protocol === 'https:' ? httpsRequest : httpRequest;
const apiTimeoutMs = Number(process.env['API_TIMEOUT_MS'] || 120_000);

const app = express();
const angularApp = new AngularNodeAppEngine();

/* Derrière un reverse proxy, `req.protocol` et l'IP doivent refléter la requête d'origine */
app.set('trust proxy', true);

/**
 * Relaie /api vers l'API NestJS — même rôle que proxy.conf.json avec `ng serve`.
 *
 * Deux précautions pour les réponses en flux (`text/event-stream` du chat) :
 * - les en-têtes partent immédiatement, sans mise en cache ni bufferisation ;
 * - si le navigateur ferme la connexion (onglet fermé, bouton « Arrêter »),
 *   la requête amont est détruite, ce qui interrompt la génération côté API.
 */
app.use('/api', (req, res) => {
  const upstream = apiRequest(
    {
      protocol: apiTarget.protocol,
      hostname: apiTarget.hostname,
      port: apiPort,
      path: apiBasePath + req.originalUrl,
      method: req.method,
      headers: {
        ...req.headers,
        host: apiTarget.host,
        'x-forwarded-host': req.headers.host ?? '',
        'x-forwarded-proto': req.protocol,
      },
    },
    apiResponse => {
      const headers: Record<string, string | string[] | number | undefined> = { ...apiResponse.headers, 'cache-control': 'no-store' };
      if (String(apiResponse.headers['content-type'] ?? '').startsWith('text/event-stream')) {
        headers['x-accel-buffering'] = 'no';
      }

      res.writeHead(apiResponse.statusCode ?? 502, headers);
      res.flushHeaders?.();
      apiResponse.pipe(res);
    },
  );

  upstream.setTimeout(apiTimeoutMs, () => {
    upstream.destroy();
    if (!res.headersSent) res.status(504).json({ message: "L'API n'a pas répondu à temps." });
    else res.end();
  });

  upstream.on('error', () => {
    if (!res.headersSent) res.status(502).json({ message: "L'API est injoignable." });
    else res.end();
  });

  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
});

/**
 * Sonde de disponibilité : le relais répond, et indique si l'API répond aussi.
 * Utilisée par les scripts de déploiement et par `npm run health`.
 */
app.get('/healthz', async (_req, res) => {
  try {
    const probe = await fetch(new URL('/api', apiTarget.origin + apiBasePath), { signal: AbortSignal.timeout(3000) });
    res.json({ relay: 'ok', api: probe.status < 500 ? 'up' : 'error', status: probe.status });
  } catch {
    res.status(503).json({ relay: 'ok', api: 'down' });
  }
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
