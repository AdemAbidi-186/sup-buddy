import { Controller, Get, Module } from '@nestjs/common';
import { AdminController } from './modules/admin/admin.controller';
import { AiSettingsController } from './modules/admin/ai-settings.controller';
import { AssistantSettingsController } from './modules/admin/assistant-settings.controller';
import { AuthModule } from './modules/auth/auth.module';
import { ChatsModule } from './modules/chats/chats.module';
import { ContactController } from './modules/contact/contact.controller';
import { DocumentsModule } from './modules/documents/documents.module';
import { ProgressModule } from './modules/progress/progress.module';
import { SearchController } from './modules/search/search.controller';
import { StudyModule } from './modules/study/study.module';
import { SubjectsModule } from './modules/subjects/subjects.module';
import { RagClientModule } from './rag-client/rag-client.module';
import { StorageModule } from './storage/storage.module';

@Controller('health')
class HealthController {
  @Get()
  health() {
    return { status: 'ok' };
  }
}

@Module({
  imports: [StorageModule, RagClientModule, AuthModule, ProgressModule, SubjectsModule, DocumentsModule, ChatsModule, StudyModule],
  controllers: [HealthController, SearchController, ContactController, AdminController, AiSettingsController, AssistantSettingsController],
})
export class AppModule {}
