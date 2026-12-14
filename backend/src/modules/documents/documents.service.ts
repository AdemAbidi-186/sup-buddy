import { BadRequestException, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { readFile } from 'fs/promises';
import { extname, join } from 'path';
import { AiServiceError, ExtractedDocument, RagClientService } from '../../rag-client/rag-client.service';
import { DbService } from '../../storage/db.service';
import { DocumentRecord } from '../../storage/db.types';
import { ActivityService } from '../progress/activity.service';

export const ALLOWED_EXTENSIONS = ['.pdf', '.txt', '.md', '.docx', '.pptx'];
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const TEXT_EXTENSIONS = ['.txt', '.md'];

@Injectable()
export class DocumentsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly db: DbService,
    private readonly activity: ActivityService,
    private readonly rag: RagClientService,
  ) {}

  /* Reprend les imports coupés par un arrêt de l'API, et ceux faits avant que le texte des PDF ne soit lu */
  onApplicationBootstrap() {
    const read = new Set(this.db.data.passages.map(p => p.documentId));
    for (const doc of this.db.data.documents) {
      if (!doc.storedFile) continue;
      if (doc.status === 'processing' || (doc.status === 'indexed' && !read.has(doc.id))) this.startIndexing(doc);
    }
  }

  list(filters: { subject?: string; q?: string }) {
    const q = filters.q?.toLowerCase().trim();
    return this.db.data.documents
      .filter(d => !filters.subject || d.subject === filters.subject)
      .filter(d => !q || d.title.toLowerCase().includes(q))
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
      .map(toPublic);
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

    const doc: DocumentRecord = {
      id,
      title,
      subject,
      /* Connu une fois le fichier lu */
      pageCount: 0,
      sizeBytes: file.size,
      uploadedAt: new Date().toISOString(),
      uploadedBy: userId,
      status: 'processing',
      storedFile,
    };
    this.db.data.documents.push(doc);
    this.activity.log(userId, 'upload', `Import de ${title}`, 2);

    this.startIndexing(doc);
    return toPublic(doc);
  }

  /** Page d'un cours telle que l'assistant la connaît ; le site affiche le vrai PDF quand il existe. */
  page(id: string, page: number) {
    const doc = this.get(id);
    const passages = this.db.data.passages.filter(p => p.documentId === id && p.page === page).map(p => p.text);
    return {
      documentId: id,
      title: doc.title,
      subject: doc.subject,
      page,
      pageCount: doc.pageCount,
      text: joinPassages(passages),
      hasFile: !!doc.storedFile,
      isPdf: !!doc.storedFile && extname(doc.storedFile) === '.pdf',
    };
  }

  async file(id: string) {
    const { storedFile, title } = this.get(id);
    if (!storedFile) throw new NotFoundException("Ce cours de démonstration n'a pas de fichier");
    const type = extname(storedFile) === '.pdf' ? 'application/pdf' : 'application/octet-stream';
    try {
      return { content: await readFile(join(this.db.dataDir, 'uploads', storedFile)), title, type };
    } catch {
      throw new NotFoundException('Le fichier de ce cours est introuvable');
    }
  }

  private get(id: string): DocumentRecord {
    const doc = this.db.data.documents.find(d => d.id === id);
    if (!doc) throw new NotFoundException("Ce cours n'existe plus dans la bibliothèque");
    return doc;
  }

  /* Relance la lecture d'un cours en échec (service arrêté, par exemple) */
  retry(id: string) {
    const doc = this.get(id);
    if (doc.status !== 'error' || !doc.storedFile) throw new BadRequestException("Ce document n'est pas en erreur");
    this.startIndexing(doc);
    return toPublic(doc);
  }

  remove(id: string) {
    const doc = this.get(id);
    this.db.data.documents = this.db.data.documents.filter(d => d.id !== id);
    this.db.data.passages = this.db.data.passages.filter(p => p.documentId !== id);
    /* Ses questions citeraient une page qui n'existe plus */
    this.db.data.quizQuestions = this.db.data.quizQuestions.filter(q => q.documentId !== id);
    if (doc.storedFile) rmSync(join(this.db.dataDir, 'uploads', doc.storedFile), { force: true });
    this.db.save();
  }

  /* La lecture continue après la réponse HTTP ; le site suit le statut du document */
  private startIndexing(doc: DocumentRecord) {
    doc.status = 'processing';
    delete doc.note;
    this.db.save();
    void this.index(doc);
  }

  private async index(doc: DocumentRecord) {
    let result: ExtractedDocument | undefined;
    let failure = '';
    try {
      result = await this.read(doc.storedFile!);
      if (!result.passages.length) failure = emptyReason(result);
    } catch (err) {
      if (!(err instanceof AiServiceError)) this.logger.error(`Indexation de ${doc.id} : ${(err as Error).message}`);
      failure = err instanceof AiServiceError ? err.message : 'La lecture de ce document a échoué.';
    }

    /* Le document a pu être supprimé pendant la lecture */
    if (!this.db.data.documents.includes(doc)) return;

    this.db.data.passages = this.db.data.passages.filter(p => p.documentId !== doc.id);
    if (result) doc.pageCount = result.pageCount;
    if (failure || !result) {
      doc.status = 'error';
      doc.note = failure;
    } else {
      for (const p of result.passages) this.db.data.passages.push({ id: randomUUID(), documentId: doc.id, page: p.page, text: p.text });
      doc.status = 'indexed';
      if (result.scannedPages.length) doc.note = scannedNote(result.scannedPages);
    }
    this.db.save();
  }

  /* Les fichiers texte sont lus ici ; les autres formats par le service IA */
  private async read(storedFile: string): Promise<ExtractedDocument> {
    const file = await readFile(join(this.db.dataDir, 'uploads', storedFile));
    const ext = extname(storedFile);
    if (!TEXT_EXTENSIONS.includes(ext)) return this.rag.extract(file, ext);

    const passages = chunk(decodeText(file)).map((text, i) => ({ page: Math.floor(i / 3) + 1, text }));
    return { pageCount: passages.at(-1)?.page ?? 0, passages, scannedPages: [] };
  }
}

/* Le nom du fichier sur le disque reste interne à l'API */
function toPublic({ storedFile: _, ...doc }: DocumentRecord) {
  return doc;
}

/** Recolle les passages d'une page, qui se chevauchent pour la recherche. */
export function joinPassages(passages: string[]): string {
  return passages.reduce((text, next) => {
    for (let n = Math.min(text.length, next.length, 300); n >= 10; n--) {
      if (text.endsWith(next.slice(0, n))) return text + next.slice(n);
    }
    return text ? `${text}\n\n${next}` : next;
  }, '');
}

/* UTF-8, ou Windows-1252 pour les anciens fichiers du Bloc-notes : sinon les accents sont perdus */
export function decodeText(file: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(file);
  } catch {
    return new TextDecoder('windows-1252').decode(file);
  }
}

function emptyReason({ scannedPages }: ExtractedDocument): string {
  return scannedPages.length
    ? 'Ce document est scanné : ses pages sont des images, dont le texte ne peut pas encore être lu.'
    : 'Aucun texte trouvé dans ce document.';
}

/** « 3 pages scannées non lues : 4, 7, 9 » */
export function scannedNote(pages: number[]): string {
  const shown = pages.slice(0, 8).join(', ') + (pages.length > 8 ? '…' : '');
  return pages.length === 1 ? `1 page scannée non lue : ${shown}` : `${pages.length} pages scannées non lues : ${shown}`;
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
