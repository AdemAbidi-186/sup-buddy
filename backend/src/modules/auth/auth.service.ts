import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcryptjs';
import { UserRecord } from '../../storage/db.types';
import { UsersService } from '../users/users.service';
import { AttemptLimiter } from './attempt-limiter';
import { ChangePasswordDto, LoginDto, RegisterDto } from './auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly limiter: AttemptLimiter,
  ) {}

  async register(dto: RegisterDto) {
    if (this.users.findByEmail(dto.email)) throw new ConflictException('Un compte existe déjà avec cette adresse');
    const user = this.users.create(dto.fullName.trim(), dto.email, await hash(dto.password, 10));
    return this.session(user);
  }

  /* Essais comptés par compte et par adresse : un inconnu ne peut pas bloquer le compte d'un autre depuis chez lui */
  async login(dto: LoginDto, ip: string) {
    const key = `${dto.email.trim().toLowerCase()}|${ip}`;
    this.limiter.take(key);
    const user = this.users.findByEmail(dto.email);
    /* Même message dans les deux cas pour ne pas révéler les comptes existants */
    if (!user || !(await compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('E-mail ou mot de passe incorrect');
    }
    this.limiter.clear(key);
    this.users.touch(user.id);
    return this.session(user);
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    await this.checkPassword(userId, dto.currentPassword);
    const user = this.users.update(userId, {
      passwordHash: await hash(dto.newPassword, 10),
      sessionsValidFrom: Math.floor(Date.now() / 1000),
    });
    return this.session(user);
  }

  async deleteAccount(userId: string, password: string) {
    const user = await this.checkPassword(userId, password);
    if (user.role === 'admin') throw new BadRequestException("Un compte administrateur ne peut pas être supprimé d'ici");
    this.users.remove(userId);
  }

  /* 400 et non 401 : le site prendrait un 401 pour une session expirée et déconnecterait */
  private async checkPassword(userId: string, password: string) {
    const user = this.users.get(userId);
    this.limiter.take(userId);
    if (!(await compare(password, user.passwordHash))) throw new BadRequestException('Mot de passe actuel incorrect');
    this.limiter.clear(userId);
    return user;
  }

  private session(user: UserRecord) {
    const token = this.jwt.sign({ sub: user.id, email: user.email, role: user.role });
    return { token, user: this.users.toPublic(user) };
  }
}
