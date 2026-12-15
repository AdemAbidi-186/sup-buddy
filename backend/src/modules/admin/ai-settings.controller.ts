import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Post, Put, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import { Roles } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AiSettingsService } from '../../rag-client/ai-settings.service';
import { AiServiceError, RagClientService } from '../../rag-client/rag-client.service';

class ProviderDto {
  @IsString()
  provider: string;

  /* Absente : celle déjà enregistrée. Sans espace ni accent : elle voyage dans un en-tête */
  @IsOptional()
  @IsString()
  @Matches(/^[\x21-\x7e]{0,300}$/, { message: 'La clé API contient des caractères invalides' })
  apiKey?: string;
}

class SaveDto extends ProviderDto {
  @IsString()
  @Length(1, 150)
  @Matches(/^[\x21-\x7e]+$/, { message: 'Le nom du modèle contient des caractères invalides' })
  model: string;
}

@Controller('admin/ai')
@UseGuards(JwtAuthGuard)
@Roles('admin')
export class AiSettingsController {
  constructor(
    private readonly settings: AiSettingsService,
    private readonly rag: RagClientService,
  ) {}

  /* localUp : sans clé, c'est Ollama qui doit tourner */
  @Get()
  async describe() {
    const settings = this.settings.describe();
    return { ...settings, localUp: settings.provider !== 'local' || (await this.rag.isOllamaUp()) };
  }

  @Post('models')
  @HttpCode(200)
  async models(@Body() dto: ProviderDto) {
    const headers = this.settings.headers(this.settings.resolve(dto.provider, dto.apiKey));
    return explained(this.rag.listModels(headers));
  }

  /* Rien n'est enregistré sans une vraie réponse du modèle */
  @Put()
  async save(@Body() dto: SaveDto) {
    const credentials = this.settings.resolve(dto.provider, dto.apiKey, dto.model);
    const { vision } = await explained(this.rag.checkModel(this.settings.headers(credentials)));
    this.settings.save({ ...credentials, vision });
    return this.describe();
  }

  @Delete()
  @HttpCode(200)
  clear() {
    this.settings.clear();
    return this.describe();
  }
}

async function explained<T>(result: Promise<T>): Promise<T> {
  try {
    return await result;
  } catch (err) {
    if (err instanceof AiServiceError) throw new BadRequestException(err.message);
    throw err;
  }
}
