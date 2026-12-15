import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { readFile } from 'fs/promises';
import { extname, join } from 'path';
import { AssistantSettingsService } from '../../rag-client/assistant-settings.service';
import { AiServiceError, AiUnavailableError, ExtractedDocument, RagClientService } from '../../rag-client/rag-client.service';
import { DbService } from '../../storage/db.service';
import { DocumentRecord } from '../../storage/db.types';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ActivityService } from '../progress/activity.service';
import { SubjectsService, UNSORTED } from '../subjects/subjects.service';

export const ALLOWED_EXTENSIONS = ['.pdf', '.txt', '.md', '.docx', '.pptx'];
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const TEXT_EXTENSIONS = ['.txt', '.md'];
/* En dessous, la première page lue d'un scan n'est souvent qu'une page de garde */
const ENOUGH_TO_SORT = 300;

export interface SubjectChoice {
  subject?: string;
  newSubject?: string;
}

@Injectable()
export class DocumentsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DocumentsService.name);
  /* Cours dont les pages scannées sont en cours de lecture, ou en attente de leur tour */
  private readonly scanning = new Set<string>();
  /* Un seul cours à la fois : la carte graphique sert aussi à répondre aux questions */
  private scanQueue: Promise<void> = Promise.resolve();
  /* Cours dont la matière est en cours de recherche. Un à la fois : le suivant voit la matière qui vient d'être créée */
  private readonly sorting = new Set<string>();
  private sortQueue: Promise<void> = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly db: DbService,
    private readonly activity: ActivityService,
    private readonly rag: RagClientService,
    private readonly subjects: SubjectsService,
    private readonly assistant: AssistantSettingsService,
  ) {}

  /* Reprend les imports coupés par un arrêt de l'API, et ceux faits avant que le texte des PDF ne soit lu */
  onApplicationBootstrap() {
    const read = new Set(this.db.data.passages.map(p => p.documentId));
    for (const doc of this.db.data.documents) {
      if (!doc.storedFile) continue;
      if (doc.status === 'processing' || (doc.status === 'indexed' && !read.has(doc.id))) this.startIndexing(doc);
      else {
        if (doc.unreadPages?.length) this.startScan(doc);
        if (doc.sorting === 'pending') void this.sort(doc);
      }
    }
  }

  onApplicationShutdown() {
    this.stopped = true;
  }

  list(filters: { subject?: string; q?: string }) {
    const q = filters.q?.toLowerCase().trim();
    return this.db.data.documents
      .filter(d => !filters.subject || d.subject === filters.subject)
      .filter(d => !q || d.title.toLowerCase().includes(q))
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
      .map(d => this.toPublic(d));
  }

  upload(userId: string, file: Express.Multer.File | undefined, choice: SubjectChoice) {
    if (!file) throw new BadRequestException('Aucun fichier reçu');
    const ext = extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      throw new BadRequestException(`Format non pris en charge. Formats acceptés : ${ALLOWED_EXTENSIONS.join(', ')}`);
    }
    const subject = this.chosen(choice);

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
      subject: subject ?? UNSORTED,
      /* Connu une fois le fichier lu */
      pageCount: 0,
      sizeBytes: file.size,
      uploadedAt: new Date().toISOString(),
      uploadedBy: userId,
      status: 'processing',
      storedFile,
      ...(!subject && { sorting: 'pending' as const }),
    };
    this.db.data.documents.push(doc);
    this.activity.log(userId, 'upload', `Import de ${title}`, 2);

    this.startIndexing(doc);
    return this.toPublic(doc);
  }

  /* Matière demandée, créée si besoin ; undefined : à trouver automatiquement */
  private chosen({ subject, newSubject }: SubjectChoice): string | undefined {
    if (newSubject) return this.subjects.findOrCreate(newSubject).name;
    if (!subject) return undefined;
    if (!this.db.data.subjects.some(s => s.name === subject)) throw new BadRequestException('Matière inconnue');
    return subject;
  }

  setSubject(user: AuthUser, id: string, choice: SubjectChoice) {
    const doc = this.get(id);
    if (doc.uploadedBy !== user.sub && user.role !== 'admin') {
      throw new ForbiddenException("Seul l'étudiant qui a importé ce cours, ou l'administration, peut changer sa matière");
    }
    const subject = this.chosen(choice);
    if (!subject) throw new BadRequestException('Choisissez une matière');
    delete doc.sorting;
    this.subjects.move(doc, subject);
    this.db.save();
    return this.toPublic(doc);
  }

  /**
   * Trouve la matière d'un cours importé sans la préciser : l'IA choisit parmi les matières existantes ou en
   * propose une nouvelle. Sans elle, on compare aux mots des autres cours ; dans le doute, le cours reste « À classer ».
   */
  private sort(doc: DocumentRecord): Promise<void> {
    if (doc.sorting !== 'pending' || this.sorting.has(doc.id)) return Promise.resolve();
    this.sorting.add(doc.id);
    this.sortQueue = this.sortQueue
      .then(() => this.findSubject(doc))
      .catch(err => this.logger.error(`Classement de ${doc.id} : ${(err as Error).message}`))
      .finally(() => this.sorting.delete(doc.id));
    return this.sortQueue;
  }

  private async findSubject(doc: DocumentRecord) {
    const text = this.textOf(doc);
    let name: string | undefined;
    try {
      name = await this.rag.classify(doc.title, text, this.subjects.described());
    } catch (err) {
      if (!(err instanceof AiServiceError)) throw err;
      name = this.subjects.guess(doc.title, text);
    }
    /* Entre-temps : cours supprimé, ou matière choisie à la main */
    if (!name || this.stopped || !this.db.data.documents.includes(doc) || doc.sorting !== 'pending') return;
    let subject: string;
    try {
      subject = this.subjects.findOrCreate(name, true).name;
    } catch (err) {
      /* Nom inutilisable proposé par l'IA */
      if (err instanceof BadRequestException) return;
      throw err;
    }
    doc.sorting = 'auto';
    this.subjects.move(doc, subject);
    this.db.save();
  }

  private textOf(doc: DocumentRecord): string {
    return this.db.data.passages
      .filter(p => p.documentId === doc.id)
      .map(p => p.text)
      .join('\n')
      .slice(0, 6000);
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

  /* Relance la lecture d'un cours en échec, ou de ses pages scannées restantes (service arrêté, par exemple) */
  retry(id: string) {
    const doc = this.get(id);
    if (!doc.storedFile || !this.canResume(doc)) throw new BadRequestException('Il ne reste rien à lire dans ce document');
    if (doc.unreadPages?.length) this.startScan(doc);
    else this.startIndexing(doc);
    return this.toPublic(doc);
  }

  remove(id: string) {
    const doc = this.get(id);
    this.db.data.documents = this.db.data.documents.filter(d => d.id !== id);
    this.db.data.passages = this.db.data.passages.filter(p => p.documentId !== id);
    /* Ses questions citeraient une page qui n'existe plus */
    this.db.data.quizQuestions = this.db.data.quizQuestions.filter(q => q.documentId !== id);
    this.subjects.dropIfUnused(doc.subject);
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
      if (!result.passages.length && !result.scannedPages.length) failure = 'Aucun texte trouvé dans ce document.';
    } catch (err) {
      if (!(err instanceof AiServiceError)) this.logger.error(`Indexation de ${doc.id} : ${(err as Error).message}`);
      failure = err instanceof AiServiceError ? err.message : 'La lecture de ce document a échoué.';
    }

    /* Le document a pu être supprimé pendant la lecture */
    if (!this.db.data.documents.includes(doc)) return;

    /* Nouvelle lecture d'un cours déjà connu, service arrêté : on garde ce qui avait été lu */
    if (!result && this.db.data.passages.some(p => p.documentId === doc.id)) {
      doc.status = 'indexed';
      doc.note = `Pages scannées non lues. ${failure}`;
      this.db.save();
      return;
    }

    this.db.data.passages = this.db.data.passages.filter(p => p.documentId !== doc.id);
    if (result) doc.pageCount = result.pageCount;
    if (failure || !result) {
      doc.status = 'error';
      doc.note = failure;
    } else {
      this.addPassages(doc, result.passages);
      /* Les pages déjà lisibles servent tout de suite ; les pages scannées s'ajoutent au fur et à mesure */
      if (result.passages.length) {
        doc.status = 'indexed';
        if (!result.scannedPages.length || this.textOf(doc).length >= ENOUGH_TO_SORT) void this.sort(doc);
      }
      if (result.scannedPages.length) {
        doc.scannedPages = result.scannedPages;
        doc.unreadPages = [...result.scannedPages];
        this.startScan(doc);
      }
    }
    this.db.save();
  }

  private addPassages(doc: DocumentRecord, passages: ExtractedDocument['passages']) {
    const added = passages.map(p => ({ id: randomUUID(), documentId: doc.id, page: p.page, text: p.text }));
    const all = this.db.data.passages;
    /* Dans l'ordre des pages : la fiche et les exercices parcourent le cours du début à la fin */
    const own = [...all.filter(p => p.documentId === doc.id), ...added].sort((a, b) => a.page - b.page);
    this.db.data.passages = [...all.filter(p => p.documentId !== doc.id), ...own];
  }

  private hasText(doc: DocumentRecord): boolean {
    return this.db.data.passages.some(p => p.documentId === doc.id);
  }

  private startScan(doc: DocumentRecord) {
    if (this.scanning.has(doc.id)) return;
    if (!this.assistant.get().readScans) {
      /* Les pages restent à lire : « Réessayer » les reprend une fois la lecture réactivée */
      if (!this.hasText(doc)) doc.status = 'error';
      doc.note = 'La lecture des pages scannées est désactivée (Administration, Système).';
      this.db.save();
      return;
    }
    this.scanning.add(doc.id);
    if (!this.hasText(doc)) doc.status = 'processing';
    delete doc.note;
    this.db.save();
    this.scanQueue = this.scanQueue
      .then(() => this.scan(doc))
      .catch(err => this.logger.error(`Pages scannées de ${doc.id} : ${(err as Error).message}`))
      .finally(() => this.scanning.delete(doc.id));
  }

  private async scan(doc: DocumentRecord) {
    const gone = () => this.stopped || !this.db.data.documents.includes(doc);
    if (gone()) return;
    let failure = '';
    try {
      const file = await readFile(join(this.db.dataDir, 'uploads', doc.storedFile!));
      for (const page of [...doc.unreadPages!]) {
        /* Trouver une matière prend deux secondes : elle passe avant la page suivante */
        await this.sortQueue;
        if (gone()) return;
        try {
          const passages = await this.rag.readScan(file, page);
          if (gone()) return;
          this.addPassages(doc, passages);
          doc.unreadPages = doc.unreadPages!.filter(p => p !== page);
          if (passages.length) doc.status = 'indexed';
          this.db.save();
          if (this.textOf(doc).length >= ENOUGH_TO_SORT) void this.sort(doc);
        } catch (err) {
          if (gone()) return;
          if (!(err instanceof AiServiceError)) throw err;
          failure = err.message;
          /* Une page ratée n'empêche pas les suivantes ; un modèle absent, si */
          if (err instanceof AiUnavailableError) break;
        }
      }
    } catch (err) {
      this.logger.error(`Pages scannées de ${doc.id} : ${(err as Error).message}`);
      failure = 'La lecture des pages scannées a échoué.';
    }
    if (gone()) return;

    const unread = doc.unreadPages!;
    const readCount = doc.scannedPages!.length - unread.length;
    if (unread.length) doc.note = scannedNote(unread, failure);
    else if (this.hasText(doc)) doc.note = `${readCount > 1 ? `${readCount} pages scannées lues` : '1 page scannée lue'} par l'IA : vérifiez sur la page d'origine.`;
    else doc.note = 'Aucun texte trouvé dans ce document.';
    doc.status = this.hasText(doc) ? 'indexed' : 'error';
    this.db.save();
    /* Peu ou pas de texte lu : le titre suffit souvent */
    void this.sort(doc);
  }

  /* Vrai si une nouvelle lecture peut apporter du texte. Un cours importé avant la lecture des scans
     n'a que sa note pour dire que des pages n'ont pas été lues. */
  private canResume(doc: DocumentRecord): boolean {
    if (!doc.storedFile || this.scanning.has(doc.id) || doc.status === 'processing') return false;
    if (doc.status === 'error' || doc.unreadPages?.length) return true;
    return !doc.scannedPages && /scannées? non lues?/.test(doc.note ?? '');
  }

  /* Le nom du fichier sur le disque reste interne à l'API */
  private toPublic({ storedFile, scannedPages, unreadPages, sorting, ...doc }: DocumentRecord) {
    const total = scannedPages?.length ?? 0;
    const searching = sorting === 'pending' && (this.sorting.has(doc.id) || this.scanning.has(doc.id) || doc.status === 'processing');
    return {
      ...doc,
      ...(sorting && { sorting: searching ? ('running' as const) : sorting }),
      canResume: this.canResume({ ...doc, storedFile, scannedPages, unreadPages }),
      ...(this.scanning.has(doc.id) && { scan: { read: total - (unreadPages?.length ?? 0), total } }),
    };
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

/** « 3 pages scannées non lues : 4, 7, 9. Ollama n'est pas lancé. » */
export function scannedNote(pages: number[], reason = ''): string {
  const shown = pages.slice(0, 8).join(', ') + (pages.length > 8 ? '…' : '');
  const note = pages.length === 1 ? `1 page scannée non lue : ${shown}` : `${pages.length} pages scannées non lues : ${shown}`;
  if (!reason) return note;
  return `${note}${note.endsWith('…') ? '' : '.'} ${reason}`;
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
