import { Global, Module } from '@nestjs/common';
import { AiSettingsService } from './ai-settings.service';
import { AssistantSettingsService } from './assistant-settings.service';
import { RagClientService } from './rag-client.service';

@Global()
@Module({
  providers: [AiSettingsService, AssistantSettingsService, RagClientService],
  exports: [AiSettingsService, AssistantSettingsService, RagClientService],
})
export class RagClientModule {}
