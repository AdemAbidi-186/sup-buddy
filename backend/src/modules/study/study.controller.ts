import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { GenerationService } from './generation.service';
import { StudyService } from './study.service';

class AnswerDto {
  @IsUUID()
  questionId: string;

  @IsInt()
  @Min(0)
  answerIndex: number;
}

class FinishQuizDto {
  @IsOptional()
  @IsString()
  subject?: string;

  @IsInt()
  @Min(0)
  score: number;

  @IsInt()
  @Min(1)
  total: number;
}

class ExamAnswerDto {
  @IsUUID()
  questionId: string;

  @IsOptional()
  @IsInt()
  answerIndex: number | null;
}

class SubmitExamDto {
  @IsString()
  subject: string;

  @IsNumber()
  @Min(0)
  minutes: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExamAnswerDto)
  answers: ExamAnswerDto[];
}

class CreateFlashcardDto {
  @IsString()
  @Length(1, 60)
  subject: string;

  @IsString()
  @Length(2, 300)
  front: string;

  @IsString()
  @Length(1, 1000)
  back: string;
}

class ReviewDto {
  @IsInt()
  @Min(0)
  @Max(5)
  grade: number;
}

class SolveDto {
  @IsString()
  @Length(5, 3000)
  question: string;

  @IsOptional()
  @IsString()
  scope?: string;
}

class GenerateDto {
  @IsIn(['quiz', 'flashcards'])
  kind: 'quiz' | 'flashcards';

  @IsInt()
  @Min(1)
  @Max(12)
  count: number;

  @IsString()
  @Length(1, 60)
  subject: string;

  @IsOptional()
  @IsUUID()
  documentId?: string;

  @IsOptional()
  @IsString()
  @Length(0, 120)
  topic?: string;
}

const clampCount = (raw: string | undefined, fallback: number) => Math.min(20, Math.max(1, Number(raw) || fallback));

@Controller('study')
@UseGuards(JwtAuthGuard)
export class StudyController {
  constructor(
    private readonly study: StudyService,
    private readonly generation: GenerationService,
  ) {}

  /* La génération dure une minute ou plus : elle continue en arrière-plan et le site suit son avancement */
  @Post('generate')
  @HttpCode(202)
  generate(@CurrentUser() user: AuthUser, @Body() dto: GenerateDto) {
    return this.generation.start(user.sub, { ...dto, topic: dto.topic?.trim() ?? '' });
  }

  @Get('generate/:id')
  generationStatus(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.generation.status(user.sub, id);
  }

  @Delete('quiz/:id')
  @HttpCode(204)
  removeQuestion(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    this.study.removeQuestion(user, id);
  }

  @Get('quiz')
  quiz(@Query('subject') subject?: string, @Query('count') count?: string) {
    return this.study.quiz(subject || undefined, clampCount(count, 5));
  }

  @Post('quiz/answer')
  @HttpCode(200)
  answer(@CurrentUser() user: AuthUser, @Body() dto: AnswerDto) {
    return this.study.answer(user, dto.questionId, dto.answerIndex);
  }

  @Post('quiz/finish')
  @HttpCode(204)
  finish(@CurrentUser() user: AuthUser, @Body() dto: FinishQuizDto) {
    this.study.finishQuiz(user.sub, dto.subject, dto.score, dto.total);
  }

  @Get('exam')
  exam(@Query('subject') subject?: string, @Query('count') count?: string) {
    return this.study.exam(subject || undefined, clampCount(count, 8));
  }

  @Post('exam/submit')
  @HttpCode(200)
  submitExam(@CurrentUser() user: AuthUser, @Body() dto: SubmitExamDto) {
    return this.study.submitExam(user.sub, dto.subject, dto.answers, dto.minutes);
  }

  @Get('flashcards')
  flashcards(@CurrentUser() user: AuthUser, @Query('due') due?: string) {
    return this.study.flashcards(user.sub, due === 'true');
  }

  @Post('flashcards')
  createFlashcard(@CurrentUser() user: AuthUser, @Body() dto: CreateFlashcardDto) {
    return this.study.createFlashcard(user.sub, dto);
  }

  @Post('flashcards/:id/review')
  @HttpCode(200)
  review(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReviewDto) {
    return this.study.review(user.sub, id, dto.grade);
  }

  @Delete('flashcards/:id')
  @HttpCode(204)
  removeFlashcard(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    this.study.removeFlashcard(user.sub, id);
  }

  @Get('summary/:documentId')
  summary(@Param('documentId') documentId: string) {
    return this.study.summary(documentId);
  }

  @Post('solve')
  @HttpCode(200)
  solve(@CurrentUser() user: AuthUser, @Body() dto: SolveDto) {
    return this.study.solve(user.sub, dto.question.trim(), dto.scope ?? 'all');
  }
}
