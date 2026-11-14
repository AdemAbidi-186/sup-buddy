import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ProgressService } from './progress.service';

@Controller('progress')
@UseGuards(JwtAuthGuard)
export class ProgressController {
  constructor(private readonly progress: ProgressService) {}

  @Get('stats')
  stats(@CurrentUser() user: AuthUser) {
    return this.progress.stats(user.sub);
  }

  @Get('course-map')
  courseMap(@CurrentUser() user: AuthUser) {
    return this.progress.courseMap(user.sub);
  }

  @Get('history')
  history(@CurrentUser() user: AuthUser, @Query('type') type?: string, @Query('q') q?: string) {
    return this.progress.history(user.sub, type || undefined, q);
  }
}
