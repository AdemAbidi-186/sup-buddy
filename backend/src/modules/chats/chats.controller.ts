import { Body, Controller, Delete, Get, Header, HttpCode, Logger, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, IsUUID, Length } from 'class-validator';
import type { Response } from 'express';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RagEvent } from '../../rag-client/rag-events';
import { ChatsService } from './chats.service';

class AskDto {
  @IsString()
  @Length(2, 2000, { message: 'La question doit contenir entre 2 et 2000 caractères' })
  content: string;

  @IsOptional()
  @IsString()
  scope?: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;
}

@Controller('chats')
@UseGuards(JwtAuthGuard)
export class ChatsController {
  private readonly logger = new Logger(ChatsController.name);

  constructor(private readonly chats: ChatsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('q') q?: string) {
    return this.chats.list(user.sub, q);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chats.get(user.sub, id);
  }

  @Get(':id/export')
  @Header('Content-Type', 'text/markdown; charset=utf-8')
  export(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chats.toMarkdown(user.sub, id);
  }

  @Post('ask')
  @HttpCode(200)
  ask(@CurrentUser() user: AuthUser, @Body() dto: AskDto) {
    return this.chats.ask(user.sub, dto.content.trim(), dto.scope ?? 'all', dto.conversationId);
  }

  /**
   * Même question, mais la réponse arrive en `text/event-stream` :
   * `status`, `sources`, `token` (un par fragment), `done`, `conversation`.
   * Le site peut ainsi afficher la réponse pendant qu'elle est rédigée.
   */
  @Post('ask/stream')
  async askStream(@CurrentUser() user: AuthUser, @Body() dto: AskDto, @Res() res: Response) {
    this.openStream(res);

    /* `res` signale la fermeture de la connexion (bouton « Arrêter », onglet fermé,
       proxy qui coupe). On ignore la fin normale de la réponse. */
    const abort = new AbortController();
    const stop = () => {
      if (!res.writableEnded) abort.abort();
    };
    res.on('close', stop);

    const send = (event: RagEvent) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`);
    };

    /* Battement régulier : un proxy couperait une connexion muette pendant la rédaction */
    const heartbeat = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) res.write(': ping\n\n');
    }, 15_000);

    try {
      await this.chats.askStream(user.sub, dto.content.trim(), dto.scope ?? 'all', dto.conversationId, send, abort.signal);
    } catch (err) {
      this.logger.error(`Flux interrompu : ${err instanceof Error ? err.message : String(err)}`);
      send({ event: 'error', data: { message: "L'assistant n'a pas pu répondre." } });
    } finally {
      clearInterval(heartbeat);
      res.off('close', stop);
      res.end();
    }
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    this.chats.remove(user.sub, id);
  }

  private openStream(res: Response) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    /* Empêche nginx et les reverse proxies de bufferiser les événements */
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
  }
}
