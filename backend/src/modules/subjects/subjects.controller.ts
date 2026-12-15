import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { IsHexColor, IsOptional, IsString, Length } from 'class-validator';
import { Roles } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { SubjectsService } from './subjects.service';

class RenameSubjectDto {
  @IsString()
  @Length(2, 60)
  name: string;
}

class CreateSubjectDto extends RenameSubjectDto {
  @IsOptional()
  @IsHexColor()
  color?: string;
}

/* Un étudiant crée une matière en important un cours (voir DocumentsController) ; la liste elle-même
   est partagée par tous, seule l'administration la modifie */
@Controller('subjects')
export class SubjectsController {
  constructor(private readonly subjects: SubjectsService) {}

  /* Liste publique : utilisée aussi par la page d'accueil */
  @Get()
  list() {
    return this.subjects.list();
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @Roles('admin')
  create(@Body() dto: CreateSubjectDto) {
    return this.subjects.create(dto.name, dto.color);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @Roles('admin')
  rename(@Param('id') id: string, @Body() dto: RenameSubjectDto) {
    return this.subjects.rename(id, dto.name);
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard)
  @Roles('admin')
  remove(@Param('id') id: string) {
    this.subjects.remove(id);
  }
}
