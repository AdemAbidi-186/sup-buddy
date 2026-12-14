import { Module } from '@nestjs/common';
import { StudyController } from './study.controller';
import { GenerationService } from './generation.service';
import { StudyService } from './study.service';

@Module({
  controllers: [StudyController],
  providers: [StudyService, GenerationService],
})
export class StudyModule {}
