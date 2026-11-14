import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { extname, join } from 'path';
import { DbService } from '../../storage/db.service';
import { DocumentRecord, PassageRecord } from '../../storage/db.types';
import { ActivityService } from '../progress/activity.service';

export const ALLOWED_EXTENSIONS = ['.pdf', '.txt', '.md', '.docx', '.pptx'];
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/* Durée simulée de l'indexation (le vrai découpage + embeddings se fera dans ai-service) */
const INDEXING_DELAY_MS = 3000;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly db: DbService,
    private readonly activity: ActivityService,
  ) {}

  list(filters: { subject?: string; q?: string }) {
    const q = filters.q?.toLowerCase().trim();
    return this.db.data.documents
      .filter(d => !filters.subject || d.subject === filters.subject)
      .filter(d => !q || d.title.toLowerCase().includes(q))
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
      .map(({ storedFile, ...d }) => d);
  }

  upload(userId: string, file: Express.Multer.File | undefined, subject: string) {
    if (!file) throw new BadRequestException('Aucun fichier reçu');
    const ext = extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      throw new BadRequestException(`Format non pris en charge. Formats acceptés : ${ALLOWED_EXTENSIONS.join(', ')}`);
    }
    if (!this.db.data.subjects.some(s => s.name === subject)) throw new BadRequestException('Matière inconnue');

    /* multer décode le nom en latin1 : on le ramène en UTF-8 pour garder les accents */
    const title = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const id = randomUUID();
    const dir = join(this.db.dataDir, 'uploads');
    mkdirSync(dir, { recursive: true });
    const storedFile = `${id}${ext}`;
    writeFileSync(join(dir, storedFile), file.buffer);

    const text = ext === '.txt' || ext === '.md' ? file.buffer.toString('utf8') : '';
    const doc: DocumentRecord = {
      id,
      title,
      subject,
      pageCount: ext === '.pdf' ? countPdfPages(file.buffer) : Math.max(1, Math.ceil(text.length / 3000)),
      sizeBytes: file.size,
      uploadedAt: new Date().toISOString(),
      uploadedBy: userId,
      status: 'processing',
      storedFile,
    };
    this.db.data.documents.push(doc);
    this.activity.log(userId, 'upload', `Import de ${title}`, 2);

    setTimeout(() => this.finishIndexing(doc.id, text), INDEXING_DELAY_MS);
    const { storedFile: _, ...publicDoc } = doc;
    return publicDoc;
  }

  remove(id: string) {
    const doc = this.db.data.documents.find(d => d.id === id);
    if (!doc) throw new NotFoundException('Document introuvable');
    this.db.data.documents = this.db.data.documents.filter(d => d.id !== id);
    this.db.data.passages = this.db.data.passages.filter(p => p.documentId !== id);
    if (doc.storedFile) rmSync(join(this.db.dataDir, 'uploads', doc.storedFile), { force: true });
    this.db.save();
  }

  /* Les fichiers texte sont découpés en passages tout de suite, et deviennent donc interrogeables */
  private finishIndexing(id: string, text: string) {
    const doc = this.db.data.documents.find(d => d.id === id);
    if (!doc) return;
    this.db.data.passages.push(...chunk(text).map((t, i): PassageRecord => ({ id: randomUUID(), documentId: id, page: Math.floor(i / 3) + 1, text: t })));
    doc.status = 'indexed';
    this.db.save();
  }
}

/* Compte les objets /Type /Page d'un PDF (estimation sans dépendance) */
export function countPdfPages(buffer: Buffer): number {
  const matches = buffer.toString('latin1').match(/\/Type\s*\/Page(?!s)/g);
  return Math.max(1, matches?.length ?? 1);
}

/* Découpe en segments d'environ 800 caractères, comme ASK */
export function chunk(text: string, size = 800): string[] {
  const paragraphs = text.split(/\n\s*\n/).map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  for (const p of paragraphs) {
    if (current && current.length + p.length > size) {
      chunks.push(current);
      current = '';
    }
    current = current ? `${current} ${p}` : p;
  }
  if (current) chunks.push(current);
  return chunks;
}
