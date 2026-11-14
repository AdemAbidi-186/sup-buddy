import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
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

  /* La bibliothèque est partagée : seule l'administration peut supprimer un cours */
  @Delete(':id')
  @HttpCode(204)
  @Roles('admin')
  remove(@Param('id') id: string) {
    this.documents.remove(id);
  }
}
