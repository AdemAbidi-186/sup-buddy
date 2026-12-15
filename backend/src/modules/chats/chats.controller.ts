import { Body, Controller, Delete, Get, Header, HttpCode, Logger, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import type { Response } from 'express';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators/current-user.decorator';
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

  /* Une image, réduite et convertie en JPEG par le site (data:image/jpeg;base64,…) */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1, { message: 'Une seule image par question' })
  @IsString({ each: true })
  @MaxLength(7_000_000, { each: true, message: 'Image trop lourde (5 Mo au plus)' })
  @Matches(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/, { each: true, message: 'Image JPEG attendue' })
  images?: string[];
}

class RunDto {
  /* Numéro du bloc ```python dans le message */
  @IsInt()
  @Min(0)
  @Max(50)
  block: number;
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

  /* Déclarée avant ':id' : sinon « features » serait pris pour un identifiant */
  @Get('features')
  features(@CurrentUser() user: AuthUser) {
    return this.chats.features(user);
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
    return this.chats.ask(user, dto.content.trim(), dto.scope ?? 'all', dto.conversationId, dto.images);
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
      await this.chats.askStream(user, dto.content.trim(), dto.scope ?? 'all', dto.conversationId, send, abort.signal, dto.images);
    } catch (err) {
      this.logger.error(`Flux interrompu : ${err instanceof Error ? err.message : String(err)}`);
      send({ event: 'error', data: { message: "L'assistant n'a pas pu répondre." } });
    } finally {
      clearInterval(heartbeat);
      res.off('close', stop);
      res.end();
    }
  }

  /* Image jointe à une question ; seulement pour l'auteur de la conversation */
  @Get(':id/images/:imageId')
  image(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('imageId') imageId: string, @Res() res: Response) {
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(this.chats.imagePath(user.sub, id, imageId));
  }

  /* Exécute un bloc Python d'une réponse ; l'administrateur a relu le code et confirmé sur le site */
  @Post(':id/messages/:messageId/run')
  @Roles('admin')
  @HttpCode(200)
  run(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('messageId') messageId: string, @Body() dto: RunDto) {
    return this.chats.runCode(user, id, messageId, dto.block);
  }

  @Post(':id/messages/:messageId/fix')
  @Roles('admin')
  @HttpCode(200)
  fix(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('messageId') messageId: string) {
    return this.chats.fixCode(user, id, messageId);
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
