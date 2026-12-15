import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { Roles } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AssistantSettingsService, DEFAULT_SETTINGS } from '../../rag-client/assistant-settings.service';
import { RagClientService } from '../../rag-client/rag-client.service';

class SettingsDto {
  @IsOptional() @IsBoolean() generalKnowledge?: boolean;
  @IsOptional() @IsBoolean() webSearch?: boolean;
  @IsOptional() @IsBoolean() thinking?: boolean;
  @IsOptional() @IsBoolean() rewriteFollowUps?: boolean;

  /* Vide : le modèle du .env. Sans espace : il voyage dans un en-tête */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Matches(/^[\x21-\x7e]*$/, { message: 'Nom de modèle invalide' })
  localModel?: string;

  /* Comme Ollama : 30m, 1h, 90s, ou 0 pour décharger après chaque réponse */
  @IsOptional()
  @Matches(/^(0|\d{1,4}[smh])$/, { message: 'Durée invalide : par exemple 30m, 1h ou 0' })
  keepAlive?: string;

  @IsOptional() @IsBoolean() readScans?: boolean;
  @IsOptional() @IsBoolean() python?: boolean;
  @IsOptional() @IsInt() @Min(5) @Max(300) pythonTimeout?: number;
  @IsOptional() @IsBoolean() pythonAutoFix?: boolean;
}

@Controller('admin/assistant')
@UseGuards(JwtAuthGuard)
@Roles('admin')
export class AssistantSettingsController {
  constructor(
    private readonly settings: AssistantSettingsService,
    private readonly rag: RagClientService,
  ) {}

  /* localModels : modèles installés dans Ollama, vide s'il est arrêté */
  @Get()
  async describe() {
    return { settings: this.settings.get(), defaults: DEFAULT_SETTINGS, localModels: await this.rag.localModels() };
  }

  @Put()
  async save(@Body() dto: SettingsDto) {
    this.settings.update(dto);
    return this.describe();
  }
}
