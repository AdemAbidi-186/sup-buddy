import { BadRequestException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { AssistantSettingsService } from '../../rag-client/assistant-settings.service';
import { AiServiceError, RagAnswer, RagClientService } from '../../rag-client/rag-client.service';
import { ChatTurn, RagEvent } from '../../rag-client/rag-events';
import { DbService } from '../../storage/db.service';
import { Citation, ConversationRecord, MessageRecord } from '../../storage/db.types';
import { ActivityService } from '../progress/activity.service';

@Injectable()
export class ChatsService {
  constructor(
    private readonly db: DbService,
    private readonly rag: RagClientService,
    private readonly activity: ActivityService,
    private readonly assistant: AssistantSettingsService,
  ) {}

  /** Ce que le site peut proposer à cet utilisateur : exécuter le code Python, en demander la correction. */
  features(user: AuthUser) {
    const s = this.assistant.get();
    const python = s.python && user.role === 'admin';
    return { python, pythonAutoFix: python && s.pythonAutoFix, pythonTimeout: s.pythonTimeout };
  }

  list(userId: string, q?: string) {
    const query = q?.toLowerCase().trim();
    return this.db.data.conversations
      .filter(c => c.userId === userId)
      .filter(c => !query || c.title.toLowerCase().includes(query) || c.messages.some(m => m.content.toLowerCase().includes(query)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(({ messages, ...c }) => ({
        ...c,
        messageCount: messages.length,
        preview: messages.at(-1)?.content.slice(0, 140) ?? '',
      }));
  }

  get(userId: string, id: string) {
    const conversation = this.db.data.conversations.find(c => c.id === id && c.userId === userId);
    if (!conversation) throw new NotFoundException('Conversation introuvable');
    return conversation;
  }

  /* Pose une question ; crée la conversation si aucun id n'est fourni */
  async ask(user: AuthUser, content: string, scope: string, conversationId?: string, images: string[] = []): Promise<ConversationRecord> {
    const pictures = images.map(decodeImage);
    const { conversation, questionId } = this.start(user.sub, content, scope, conversationId);
    this.attach(conversation, questionId, pictures);
    const answer = await this.rag.ask(content, scope, { images: pictures.map(p => p.toString('base64')), admin: user.role === 'admin' });

    this.append(conversation, buildReply(answer.content, answer.sources, answer.mode, false, undefined, answer));
    this.activity.log(user.sub, 'chat', `Question : ${titleFrom(content)}`, 3);
    this.db.save();
    return conversation;
  }

  /**
   * Variante en flux : la réponse est diffusée à mesure qu'elle est générée.
   * Le message n'est enregistré qu'à la fin (ou à l'arrêt demandé par l'utilisateur),
   * pour ne jamais laisser une réponse vide dans l'historique.
   */
  async askStream(
    user: AuthUser,
    content: string,
    scope: string,
    conversationId: string | undefined,
    emit: (event: RagEvent) => void,
    signal: AbortSignal,
    images: string[] = [],
  ): Promise<{ conversationId: string; messageId: string; interrupted: boolean }> {
    const userId = user.sub;
    const pictures = images.map(decodeImage);
    const { conversation, history, questionId } = this.start(userId, content, scope, conversationId);
    this.attach(conversation, questionId, pictures);
    const isNew = !conversationId;

    /* L'identifiant part avant la génération : si l'utilisateur arrête avant le
       premier mot, le site sait déjà quelle conversation reprendre. */
    emit({ event: 'conversation', data: { conversationId: conversation.id, messageId: '', interrupted: false } });

    let text = '';
    let sources: Citation[] = [];
    let mode: 'live' | 'mock' = this.rag.mode;
    /* Le service IA peut tomber au milieu de la rédaction : la réponse est alors partielle */
    let partial = false;
    let fallback: string | undefined;
    let origin: Pick<RagAnswer, 'kind' | 'web'> = {};

    const extras = { images: pictures.map(p => p.toString('base64')), admin: user.role === 'admin' };
    for await (const event of this.rag.askStream(content, scope, history, signal, extras)) {
      if (signal.aborted) break;

      if (event.event === 'token') text += event.data.text;
      else if (event.event === 'sources') sources = event.data.sources;
      else if (event.event === 'done') {
        mode = event.data.mode;
        fallback = event.data.fallback;
        origin = { kind: event.data.kind, web: event.data.web };
        if (event.data.note) partial = true;
      }

      emit(event);
    }

    const interrupted = signal.aborted || partial;
    let messageId = '';

    /* Rien n'a été produit : on retire la question (et la conversation si elle vient
       d'être créée) pour ne pas laisser de bulle orpheline dans l'historique */
    if (text.trim().length === 0) {
      this.removeImages(conversation.messages.filter(m => m.id === questionId));
      conversation.messages = conversation.messages.filter(m => m.id !== questionId);
      if (isNew) this.db.data.conversations = this.db.data.conversations.filter(c => c.id !== conversation.id);
      this.db.save();
    } else {
      const reply = buildReply(text, sources, mode, interrupted, fallback, origin);
      messageId = reply.id;
      this.append(conversation, reply);

      this.activity.log(userId, 'chat', `Question : ${titleFrom(content)}`, 3);
      this.db.save();
    }

    emit({ event: 'conversation', data: { conversationId: conversation.id, messageId, interrupted } });
    return { conversationId: conversation.id, messageId, interrupted };
  }

  /**
   * Exécute un bloc ```python d'une réponse, après l'accord de l'administrateur sur le site.
   * Le code vient du message enregistré, pas du navigateur : ce qui tourne est ce qui a été affiché.
   */
  async runCode(user: AuthUser, conversationId: string, messageId: string, block: number): Promise<MessageRecord> {
    this.allowPython(user);
    const conversation = this.get(user.sub, conversationId);
    const code = this.codeOf(conversation, messageId, block);

    const result = await this.ai(() => this.rag.runPython(code, this.assistant.get().pythonTimeout));
    const seconds = (result.ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    const parts = [result.ok ? `**Exécution réussie** (${seconds} s)` : result.timedOut ? '**Exécution arrêtée : temps dépassé**' : "**L'exécution a échoué**"];
    if (result.output.trim()) parts.push('```text\n' + result.output.trimEnd() + '\n```');
    if (result.error.trim()) parts.push('```text\n' + result.error.trimEnd() + '\n```');
    if (result.ok && !result.output.trim() && !result.figures.length) parts.push('_Le code ne produit aucune sortie._');

    const reply = buildReply(parts.join('\n\n'), [], 'live');
    reply.run = { ok: result.ok, source: messageId, block, ...(result.timedOut ? { timedOut: true } : {}), ...(!result.ok ? { error: result.error.slice(-4000) } : {}) };
    const figures = result.figures.map(f => Buffer.from(f, 'base64'));
    if (figures.length) reply.images = this.saveImages(figures, 'png');
    this.append(conversation, reply);
    this.activity.log(user.sub, 'chat', 'Exécution de code Python', 0);
    this.db.save();
    return reply;
  }

  /** Demande au modèle une version corrigée du code d'une exécution échouée ; elle sera approuvée à son tour. */
  async fixCode(user: AuthUser, conversationId: string, runMessageId: string): Promise<MessageRecord> {
    this.allowPython(user);
    if (!this.assistant.get().pythonAutoFix) throw new ForbiddenException('La correction automatique est désactivée (Administration, Système).');
    const conversation = this.get(user.sub, conversationId);
    const run = conversation.messages.find(m => m.id === runMessageId)?.run;
    if (!run || run.ok) throw new NotFoundException('Exécution échouée introuvable');
    const code = this.codeOf(conversation, run.source, run.block);
    const index = conversation.messages.findIndex(m => m.id === run.source);
    const question = conversation.messages.slice(0, index).reverse().find(m => m.sender === 'user')?.content ?? '';

    const fixed = await this.ai(() => this.rag.fixPython(code, run.error ?? '', question));
    const reply = buildReply(`Version corrigée, à relire avant de l'exécuter :\n\n\`\`\`python\n${fixed}\n\`\`\``, [], 'live');
    this.append(conversation, reply);
    this.db.save();
    return reply;
  }

  private allowPython(user: AuthUser) {
    if (user.role !== 'admin') throw new ForbiddenException('Seul un administrateur peut exécuter du code.');
    if (!this.assistant.get().python) throw new ForbiddenException("L'exécution du code Python est désactivée (Administration, Système).");
  }

  private codeOf(conversation: ConversationRecord, messageId: string, block: number): string {
    const message = conversation.messages.find(m => m.id === messageId && m.sender === 'assistant');
    const code = message ? pythonBlocks(message.content)[block] : undefined;
    if (!code?.trim()) throw new NotFoundException('Code introuvable dans ce message');
    return code;
  }

  private async ai<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      if (err instanceof AiServiceError) throw new ServiceUnavailableException(err.message);
      throw err;
    }
  }

  remove(userId: string, id: string) {
    this.removeImages(this.get(userId, id).messages);
    this.db.data.conversations = this.db.data.conversations.filter(c => c.id !== id);
    this.db.save();
  }

  /* Export Markdown, comme dans ASK */
  toMarkdown(userId: string, id: string) {
    const c = this.get(userId, id);
    const lines = [`# ${c.title}`, '', `_Exporté depuis Sup'Buddy le ${new Date().toLocaleString('fr-FR')}_`, ''];
    for (const m of c.messages) {
      const by =
        m.mode === 'mock' ? ' (recherche locale, sans modèle d’IA)' : m.kind === 'general' ? ' (hors cours, culture générale)' : m.kind === 'web' ? ' (hors cours, d’après Wikipédia)' : '';
      lines.push(`## ${m.sender === 'user' ? 'Vous' : `Sup'Buddy${by}`}`, '', m.content, '');
      if (m.images?.length) lines.push(`_(${m.images.length} image jointe)_`, '');
      for (const s of m.sources ?? []) lines.push(`> Source : ${s.documentName}, p. ${s.pageNumber}`, '');
      for (const w of m.web ?? []) lines.push(`> Wikipédia : [${w.title}](${w.url})`, '');
    }
    return lines.join('\n');
  }

  /* Crée (ou reprend) la conversation et y ajoute la question. */
  private start(userId: string, content: string, scope: string, conversationId?: string) {
    const now = new Date().toISOString();
    let conversation: ConversationRecord;

    if (conversationId) {
      conversation = this.get(userId, conversationId);
    } else {
      conversation = { id: randomUUID(), userId, title: titleFrom(content), scope, createdAt: now, updatedAt: now, messages: [] };
      this.db.data.conversations.push(conversation);
    }

    /* Les six derniers messages servent de contexte au modèle */
    const history: ChatTurn[] = conversation.messages
      .slice(-6)
      .map(m => ({ role: m.sender, content: m.content }));

    const questionId = randomUUID();
    conversation.messages.push({ id: questionId, sender: 'user', content, timestamp: now });
    conversation.scope = scope;
    return { conversation, history, questionId };
  }

  /** Chemin d'une image jointe, si elle appartient bien à cette conversation de cet utilisateur. */
  imagePath(userId: string, conversationId: string, imageId: string): string {
    const found = this.get(userId, conversationId).messages.some(m => m.images?.includes(imageId));
    if (!found) throw new NotFoundException('Image introuvable');
    return join(this.imagesDir, imageId);
  }

  private get imagesDir() {
    return join(this.db.dataDir, 'chat-images');
  }

  /* Les images sont gardées à part de la base, comme les fichiers des cours */
  private attach(conversation: ConversationRecord, questionId: string, pictures: Buffer[]) {
    if (!pictures.length) return;
    conversation.messages.find(m => m.id === questionId)!.images = this.saveImages(pictures, 'jpg');
  }

  private saveImages(pictures: Buffer[], extension: 'jpg' | 'png'): string[] {
    mkdirSync(this.imagesDir, { recursive: true });
    return pictures.map(picture => {
      const name = `${randomUUID()}.${extension}`;
      writeFileSync(join(this.imagesDir, name), picture);
      return name;
    });
  }

  private removeImages(messages: MessageRecord[]) {
    for (const name of messages.flatMap(m => m.images ?? [])) rmSync(join(this.imagesDir, name), { force: true });
  }

  private append(conversation: ConversationRecord, message: MessageRecord) {
    conversation.messages.push(message);
    conversation.updatedAt = message.timestamp;
  }
}

function buildReply(
  text: string,
  sources: Citation[],
  mode: 'live' | 'mock',
  interrupted = false,
  fallback?: string,
  origin: Pick<RagAnswer, 'kind' | 'web'> = {},
): MessageRecord {
  return {
    id: randomUUID(),
    sender: 'assistant',
    content: text,
    sources,
    timestamp: new Date().toISOString(),
    mode,
    ...(interrupted ? { interrupted: true } : {}),
    ...(fallback ? { fallback } : {}),
    ...(origin.kind && origin.kind !== 'course' ? { kind: origin.kind } : {}),
    ...(origin.web?.length ? { web: origin.web } : {}),
  };
}

/* Blocs ```python d'un message, dans l'ordre (même règle que le site pour numéroter les boutons « Exécuter ») */
export function pythonBlocks(content: string): string[] {
  return [...content.matchAll(/```(?:python|py)[ \t]*\r?\n([\s\S]*?)```/g)].map(m => m[1]);
}

/* 5 Mo au plus ; seul le JPEG est accepté : le site convertit toutes les images */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function decodeImage(dataUrl: string): Buffer {
  const picture = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  if (picture.length > MAX_IMAGE_BYTES) throw new BadRequestException('Image trop lourde (5 Mo au plus)');
  if (picture.length < 4 || picture[0] !== 0xff || picture[1] !== 0xd8 || picture[2] !== 0xff) {
    throw new BadRequestException('Image JPEG attendue');
  }
  return picture;
}

function titleFrom(content: string) {
  const clean = content.replace(/\s+/g, ' ').trim();
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean;
}
