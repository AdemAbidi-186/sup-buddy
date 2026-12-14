import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { RagClientService } from '../../rag-client/rag-client.service';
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
  ) {}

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
  async ask(userId: string, content: string, scope: string, conversationId?: string): Promise<ConversationRecord> {
    const { conversation } = this.start(userId, content, scope, conversationId);
    const answer = await this.rag.ask(content, scope);

    this.append(conversation, buildReply(answer.content, answer.sources, answer.mode));
    this.activity.log(userId, 'chat', `Question : ${titleFrom(content)}`, 3);
    this.db.save();
    return conversation;
  }

  /**
   * Variante en flux : la réponse est diffusée à mesure qu'elle est générée.
   * Le message n'est enregistré qu'à la fin (ou à l'arrêt demandé par l'utilisateur),
   * pour ne jamais laisser une réponse vide dans l'historique.
   */
  async askStream(
    userId: string,
    content: string,
    scope: string,
    conversationId: string | undefined,
    emit: (event: RagEvent) => void,
    signal: AbortSignal,
  ): Promise<{ conversationId: string; messageId: string; interrupted: boolean }> {
    const { conversation, history, questionId } = this.start(userId, content, scope, conversationId);
    const isNew = !conversationId;

    /* L'identifiant part avant la génération : si l'utilisateur arrête avant le
       premier mot, le site sait déjà quelle conversation reprendre. */
    emit({ event: 'conversation', data: { conversationId: conversation.id, messageId: '', interrupted: false } });

    let text = '';
    let sources: Citation[] = [];
    let mode: 'live' | 'mock' = this.rag.mode;
    /* Le service IA peut tomber au milieu de la rédaction : la réponse est alors partielle */
    let partial = false;

    for await (const event of this.rag.askStream(content, scope, history, signal)) {
      if (signal.aborted) break;

      if (event.event === 'token') text += event.data.text;
      else if (event.event === 'sources') sources = event.data.sources;
      else if (event.event === 'done') {
        mode = event.data.mode;
        if (event.data.note) partial = true;
      }

      emit(event);
    }

    const interrupted = signal.aborted || partial;
    let messageId = '';

    /* Rien n'a été produit : on retire la question (et la conversation si elle vient
       d'être créée) pour ne pas laisser de bulle orpheline dans l'historique */
    if (text.trim().length === 0) {
      conversation.messages = conversation.messages.filter(m => m.id !== questionId);
      if (isNew) this.db.data.conversations = this.db.data.conversations.filter(c => c.id !== conversation.id);
      this.db.save();
    } else {
      const reply = buildReply(text, sources, mode, interrupted);
      messageId = reply.id;
      this.append(conversation, reply);

      this.activity.log(userId, 'chat', `Question : ${titleFrom(content)}`, 3);
      this.db.save();
    }

    emit({ event: 'conversation', data: { conversationId: conversation.id, messageId, interrupted } });
    return { conversationId: conversation.id, messageId, interrupted };
  }

  remove(userId: string, id: string) {
    this.get(userId, id);
    this.db.data.conversations = this.db.data.conversations.filter(c => c.id !== id);
    this.db.save();
  }

  /* Export Markdown, comme dans ASK */
  toMarkdown(userId: string, id: string) {
    const c = this.get(userId, id);
    const lines = [`# ${c.title}`, '', `_Exporté depuis Sup'Buddy le ${new Date().toLocaleString('fr-FR')}_`, ''];
    for (const m of c.messages) {
      lines.push(`## ${m.sender === 'user' ? 'Vous' : "Sup'Buddy"}`, '', m.content, '');
      for (const s of m.sources ?? []) lines.push(`> Source : ${s.documentName}, p. ${s.pageNumber}`, '');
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

  private append(conversation: ConversationRecord, message: MessageRecord) {
    conversation.messages.push(message);
    conversation.updatedAt = message.timestamp;
  }
}

function buildReply(text: string, sources: Citation[], mode: 'live' | 'mock', interrupted = false): MessageRecord {
  return {
    id: randomUUID(),
    sender: 'assistant',
    content: text,
    sources,
    timestamp: new Date().toISOString(),
    mode,
    ...(interrupted ? { interrupted: true } : {}),
  };
}

function titleFrom(content: string) {
  const clean = content.replace(/\s+/g, ' ').trim();
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean;
}
