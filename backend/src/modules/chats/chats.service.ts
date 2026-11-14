import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { RagClientService } from '../../rag-client/rag-client.service';
import { DbService } from '../../storage/db.service';
import { ConversationRecord, MessageRecord } from '../../storage/db.types';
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
    const now = new Date().toISOString();
    let conversation: ConversationRecord;
    if (conversationId) {
      conversation = this.get(userId, conversationId);
    } else {
      conversation = { id: randomUUID(), userId, title: titleFrom(content), scope, createdAt: now, updatedAt: now, messages: [] };
      this.db.data.conversations.push(conversation);
    }

    conversation.messages.push({ id: randomUUID(), sender: 'user', content, timestamp: now });
    const answer = await this.rag.ask(content, scope);
    const reply: MessageRecord = {
      id: randomUUID(),
      sender: 'assistant',
      content: answer.content,
      sources: answer.sources,
      timestamp: new Date().toISOString(),
    };
    conversation.messages.push(reply);
    conversation.scope = scope;
    conversation.updatedAt = reply.timestamp;

    this.activity.log(userId, 'chat', `Question : ${titleFrom(content)}`, 3);
    return conversation;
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
}

function titleFrom(content: string) {
  const clean = content.replace(/\s+/g, ' ').trim();
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean;
}
