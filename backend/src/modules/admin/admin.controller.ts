import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Patch, UseGuards } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RagClientService } from '../../rag-client/rag-client.service';
import { DbService } from '../../storage/db.service';
import { Role } from '../../storage/db.types';
import { UsersService } from '../users/users.service';

class UpdateRoleDto {
  @IsIn(['student', 'admin'])
  role: Role;
}

@Controller('admin')
@UseGuards(JwtAuthGuard)
@Roles('admin')
export class AdminController {
  constructor(
    private readonly db: DbService,
    private readonly users: UsersService,
    private readonly rag: RagClientService,
  ) {}

  @Get('users')
  listUsers() {
    const { users, conversations, quizAttempts } = this.db.data;
    return users.map(u => ({
      ...this.users.toPublic(u),
      conversations: conversations.filter(c => c.userId === u.id).length,
      questionsAnswered: quizAttempts.filter(a => a.userId === u.id).length,
    }));
  }

  @Patch('users/:id')
  updateRole(@CurrentUser() me: AuthUser, @Param('id') id: string, @Body() dto: UpdateRoleDto) {
    if (id === me.sub) throw new BadRequestException('Vous ne pouvez pas modifier votre propre rôle');
    return this.users.toPublic(this.users.update(id, { role: dto.role }));
  }

  @Delete('users/:id')
  @HttpCode(204)
  removeUser(@CurrentUser() me: AuthUser, @Param('id') id: string) {
    if (id === me.sub) throw new BadRequestException('Vous ne pouvez pas supprimer votre propre compte');
    this.users.remove(id);
  }

  @Get('contact-messages')
  contactMessages() {
    return [...this.db.data.contactMessages].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  }

  @Get('status')
  async status() {
    const d = this.db.data;
    return {
      api: 'ok',
      ragMode: this.rag.mode,
      aiService: (await this.rag.isAiServiceUp()) ? 'up' : 'down',
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      counts: {
        users: d.users.length,
        documents: d.documents.length,
        indexedDocuments: d.documents.filter(x => x.status === 'indexed').length,
        passages: d.passages.length,
        conversations: d.conversations.length,
        quizQuestions: d.quizQuestions.length,
      },
    };
  }
}
