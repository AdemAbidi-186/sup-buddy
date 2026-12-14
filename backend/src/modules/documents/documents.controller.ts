import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { DocumentsService, MAX_UPLOAD_BYTES } from './documents.service';

@Controller('documents')
@UseGuards(JwtAuthGuard)
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  list(@Query('subject') subject?: string, @Query('q') q?: string) {
    return this.documents.list({ subject, q });
  }

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('subject') subject: string,
  ) {
    return this.documents.upload(user.sub, file, subject);
  }

  /* Texte d'une page et description du cours, pour la visionneuse */
  @Get(':id/pages/:page')
  page(@Param('id') id: string, @Param('page', ParseIntPipe) page: number) {
    return this.documents.page(id, page);
  }

  /* Toujours en pièce jointe : un fichier importé ne doit jamais s'exécuter sur l'adresse du site */
  @Get(':id/file')
  async file(@Param('id') id: string) {
    const { content, title, type } = await this.documents.file(id);
    return new StreamableFile(content, { type, disposition: `attachment; filename*=UTF-8''${encodeURIComponent(title)}` });
  }

  /* Relance la lecture d'un cours en échec */
  @Post(':id/retry')
  @HttpCode(200)
  retry(@Param('id') id: string) {
    return this.documents.retry(id);
  }

  /* La bibliothèque est partagée : seule l'administration peut supprimer un cours */
  @Delete(':id')
  @HttpCode(204)
  @Roles('admin')
  remove(@Param('id') id: string) {
    this.documents.remove(id);
  }
}
