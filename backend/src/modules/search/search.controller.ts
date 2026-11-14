import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RagClientService } from '../../rag-client/rag-client.service';
import { DbService } from '../../storage/db.service';

/* Recherche globale de la barre du haut : documents, conversations, cartes et passages de cours */
@Controller('search')
@UseGuards(JwtAuthGuard)
export class SearchController {
  constructor(
    private readonly db: DbService,
    private readonly rag: RagClientService,
  ) {}

  @Get()
  search(@CurrentUser() user: AuthUser, @Query('q') raw = '') {
    const q = raw.toLowerCase().trim();
    if (q.length < 2) return { documents: [], conversations: [], flashcards: [], passages: [] };
    const has = (s: string) => s.toLowerCase().includes(q);
    const { documents, conversations, flashcards } = this.db.data;

    return {
      documents: documents
        .filter(d => has(d.title) || has(d.subject))
        .slice(0, 5)
        .map(d => ({ id: d.id, title: d.title, subject: d.subject })),
      conversations: conversations
        .filter(c => c.userId === user.sub && (has(c.title) || c.messages.some(m => has(m.content))))
        .slice(0, 5)
        .map(c => ({ id: c.id, title: c.title, updatedAt: c.updatedAt })),
      flashcards: flashcards
        .filter(c => c.userId === user.sub && (has(c.front) || has(c.back)))
        .slice(0, 5)
        .map(c => ({ id: c.id, front: c.front, subject: c.subject })),
      passages: this.rag.search(raw, 'all', 3).map(h => ({
        documentId: h.document.id,
        documentName: h.document.title,
        page: h.passage.page,
        text: h.passage.text,
      })),
    };
  }
}
