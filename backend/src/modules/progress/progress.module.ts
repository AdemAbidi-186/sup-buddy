import { Global, Module } from '@nestjs/common';
import { ActivityService } from './activity.service';
import { ProgressController } from './progress.controller';
import { ProgressService } from './progress.service';

/* Global : ActivityService est utilisé par les modules documents, chats et study */
@Global()
@Module({
  controllers: [ProgressController],
  providers: [ProgressService, ActivityService],
  exports: [ActivityService],
})
export class ProgressModule {}
