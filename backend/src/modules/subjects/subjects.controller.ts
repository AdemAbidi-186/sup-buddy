import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsHexColor, IsOptional, IsString, Length } from 'class-validator';
import { randomUUID } from 'crypto';
import { Roles } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { DbService } from '../../storage/db.service';

class CreateSubjectDto {
  @IsString()
  @Length(2, 60)
  name: string;

  @IsOptional()
  @IsHexColor()
  color?: string;
}

@Controller('subjects')
export class SubjectsController {
  constructor(private readonly db: DbService) {}

  /* Liste publique : utilisée aussi par la page d'accueil */
  @Get()
  list() {
    const docs = this.db.data.documents;
    return this.db.data.subjects.map(s => ({ ...s, documentCount: docs.filter(d => d.subject === s.name).length }));
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @Roles('admin')
  create(@Body() dto: CreateSubjectDto) {
    const name = dto.name.trim();
    if (this.db.data.subjects.some(s => s.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('Cette matière existe déjà');
    }
    const subject = { id: randomUUID(), name, color: dto.color ?? '#2f5d8a' };
    this.db.data.subjects.push(subject);
    this.db.save();
    return { ...subject, documentCount: 0 };
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard)
  @Roles('admin')
  remove(@Param('id') id: string) {
    const before = this.db.data.subjects.length;
    this.db.data.subjects = this.db.data.subjects.filter(s => s.id !== id);
    if (this.db.data.subjects.length === before) throw new NotFoundException('Matière introuvable');
    this.db.save();
  }
}
