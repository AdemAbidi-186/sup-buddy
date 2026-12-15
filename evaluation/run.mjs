/*
 * Rejoue questions.json sur de vrais cours et mesure les réponses de l'assistant.
 *
 *   npm --prefix backend run build
 *   node evaluation/run.mjs <dossier des cours> [rapport.json] [filtre]
 *
 * Le service IA (port 8000) et Ollama doivent tourner. L'API est lancée ici sur une base
 * temporaire, supprimée à la fin : la bibliothèque de l'application n'est jamais modifiée.
 * Les cours ne sont pas dans le dépôt : ils appartiennent à leurs enseignants.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [coursesDir, reportPath, filter = ''] = process.argv.slice(2);
if (!coursesDir) {
  console.error('Usage : node evaluation/run.mjs <dossier des cours> [rapport.json] [filtre]');
  process.exit(1);
}

const { courses, questions } = JSON.parse(readFileSync(new URL('questions.json', import.meta.url), 'utf8'));
const PORT = 3100;
const API = `http://localhost:${PORT}/api`;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const dataDir = mkdtempSync(join(tmpdir(), 'supbuddy-eval-'));
const api = spawn(process.execPath, ['dist/main.js'], {
  cwd: new URL('../backend/', import.meta.url),
  env: { ...process.env, DATA_DIR: dataDir, PORT: String(PORT), RAG_MODE: 'live' },
  stdio: 'ignore',
});

async function call(method, path, token, body) {
  const form = body instanceof FormData;
  const res = await fetch(API + path, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && !form && { 'Content-Type': 'application/json' }) },
    body: form ? body : body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} : HTTP ${res.status} ${await res.text()}`);
  return res;
}
const login = async (email, password) => (await (await call('POST', '/auth/login', null, { email, password })).json()).token;

/* Remplace les cours de démonstration par les vrais */
async function importCourses(admin) {
  for (const doc of await (await call('GET', '/documents', admin)).json()) await call('DELETE', `/documents/${doc.id}`, admin);
  for (const course of Object.values(courses)) {
    const form = new FormData();
    form.append('subject', course.subject);
    form.append('file', new Blob([readFileSync(join(coursesDir, course.file))]), course.file);
    course.id = (await (await call('POST', '/documents', admin, form)).json()).id;
  }
  for (;;) {
    const docs = await (await call('GET', '/documents', admin)).json();
    const failed = docs.find(d => d.status === 'error');
    if (failed) throw new Error(`${failed.title} n'a pas pu être lu`);
    if (docs.every(d => d.status === 'indexed')) return;
    await sleep(500);
  }
}

async function ask(token, content, conversationId) {
  const started = Date.now();
  const answer = { text: '', sources: [], mode: '', kind: '' };
  const res = await call('POST', '/chats/ask/stream', token, { content, scope: 'all', ...(conversationId && { conversationId }) });
  const stream = (await res.text()).split('\n\n');
  for (const block of stream) {
    const event = /^event: (.+)$/m.exec(block)?.[1];
    const data = /^data: (.+)$/m.exec(block)?.[1];
    if (!event || !data) continue;
    const value = JSON.parse(data);
    if (event === 'token') answer.text += value.text;
    if (event === 'sources') answer.sources = value.sources;
    if (event === 'done') Object.assign(answer, { mode: value.mode, kind: value.kind ?? 'course' });
    if (event === 'conversation') answer.conversationId = value.conversationId;
  }
  return { ...answer, ms: Date.now() - started };
}

/* Réponse hors cours (culture générale ou Wikipédia) : annoncée dès la première phrase */
const OUTSIDE = /^\*Vos cours ne traitent pas cette question/;

function check(q, { text, sources, mode, kind }) {
  if (mode !== 'live') return ["le modèle n'a pas répondu"];
  if (q.offTopic) {
    const problems = sources.length ? [`${sources.length} sources de cours affichées hors sujet`] : [];
    if (kind === 'course' && !/uniquement à partir de vos cours|Wikipédia n'a rien donné/.test(text)) problems.push('répond comme si le cours en parlait');
    if (kind !== 'course' && kind !== 'chat' && !OUTSIDE.test(text)) problems.push('réponse hors cours non annoncée');
    return problems;
  }
  if (kind !== 'course') return [`répondu hors cours (${kind}) alors que le cours en parle`];
  const problems = [];
  const wanted = s => s.documentId === courses[q.course].id && q.pages.includes(s.pageNumber);
  if (!sources.some(wanted)) problems.push('aucune source attendue');
  const stray = sources.filter(s => s.documentId !== courses[q.course].id);
  if (stray.length) problems.push(`cite un autre cours : ${stray.map(s => `${s.documentName} p.${s.pageNumber}`).join(', ')}`);
  if (!new RegExp(q.expect, 'i').test(text)) problems.push('réponse sans la notion attendue');
  if (q.wrong && new RegExp(q.wrong, 'i').test(text)) problems.push('erreur connue dans la réponse');
  /* Page citée dans le texte mais absente des sources : le modèle l'a inventée */
  for (const [, page] of text.matchAll(/\bp\.\s?(\d+)/g))
    if (!sources.some(s => s.pageNumber === Number(page))) problems.push(`page ${page} citée sans source`);
  return problems;
}

try {
  for (let i = 0; ; i++) {
    if (await fetch(`${API}/health`).then(r => r.ok, () => false)) break;
    if (i > 60) throw new Error("L'API n'a pas démarré (npm --prefix backend run build ?)");
    await sleep(500);
  }
  await importCourses(await login('admin@supbuddy.tn', 'admin1234'));
  const token = await login('demo@supbuddy.tn', 'demo1234');

  const report = [];
  for (const q of questions.filter(q => new RegExp(filter, 'i').test(`${q.ask} ${q.then ?? ''}`))) {
    let answer = await ask(token, q.ask);
    if (q.then) answer = await ask(token, q.then, answer.conversationId);
    const problems = check(q, answer);
    const sources = answer.sources.map(s => `${Object.keys(courses).find(k => courses[k].id === s.documentId)} p.${s.pageNumber}`);
    report.push({ question: q.then ? `${q.ask} → ${q.then}` : q.ask, offTopic: !!q.offTopic, problems, sources, kind: answer.kind, seconds: answer.ms / 1000, answer: answer.text });
    console.log(`${problems.length ? '✗' : '✓'} ${report.at(-1).question}  [${sources.join(', ')}] ${(answer.ms / 1000).toFixed(1)} s ${problems.join(' ; ')}`);
  }

  const score = list => `${list.filter(r => !r.problems.length).length}/${list.length}`;
  console.log(`\nSur le cours : ${score(report.filter(r => !r.offTopic))}   Hors sujet : ${score(report.filter(r => r.offTopic))}`);
  if (reportPath) writeFileSync(reportPath, JSON.stringify(report, null, 2));
} finally {
  api.kill();
  await new Promise(resolve => (api.exitCode === null ? api.once('exit', resolve) : resolve()));
  rmSync(dataDir, { recursive: true, force: true });
}
