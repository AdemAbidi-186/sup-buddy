import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcryptjs';
import { UserRecord } from '../../storage/db.types';
import { UsersService } from '../users/users.service';
import { LoginDto, RegisterDto } from './auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    if (this.users.findByEmail(dto.email)) throw new ConflictException('Un compte existe déjà avec cette adresse');
    const user = this.users.create(dto.fullName.trim(), dto.email, await hash(dto.password, 10));
    return this.session(user);
  }

  async login(dto: LoginDto) {
    const user = this.users.findByEmail(dto.email);
    /* Même message dans les deux cas pour ne pas révéler les comptes existants */
    if (!user || !(await compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('E-mail ou mot de passe incorrect');
    }
    this.users.touch(user.id);
    return this.session(user);
  }

  private session(user: UserRecord) {
    const token = this.jwt.sign({ sub: user.id, email: user.email, role: user.role });
    return { token, user: this.users.toPublic(user) };
  }
}
