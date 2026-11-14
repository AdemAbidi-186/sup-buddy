import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { IsString, Length } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { UsersService } from './users.service';

class UpdateProfileDto {
  @IsString()
  @Length(2, 80)
  fullName: string;
}

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.users.toPublic(this.users.get(user.sub));
  }

  @Patch('me')
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.users.toPublic(this.users.update(user.sub, { fullName: dto.fullName.trim() }));
  }
}
