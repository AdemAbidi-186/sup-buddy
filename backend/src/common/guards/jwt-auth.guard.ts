import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AuthUser, ROLES_KEY } from '../decorators/current-user.decorator';
import { DbService } from '../../storage/db.service';
import { Role } from '../../storage/db.types';

/* Vérifie le jeton « Authorization: Bearer … » puis, si @Roles est présent, le rôle */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly db: DbService,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Jeton manquant');

    let payload: AuthUser & { iat: number };
    try {
      payload = this.jwt.verify(token);
    } catch {
      throw new UnauthorizedException('Jeton invalide ou expiré');
    }

    /* Le jeton vit 7 jours : un compte supprimé, un mot de passe ou un rôle changé doivent compter tout de suite */
    const account = this.db.data.users.find(u => u.id === payload.sub);
    if (!account || payload.iat < (account.sessionsValidFrom ?? 0)) throw new UnauthorizedException('Session expirée');
    req.user = { sub: account.id, email: account.email, role: account.role } satisfies AuthUser;

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (roles && !roles.includes(req.user.role)) throw new ForbiddenException('Accès réservé aux administrateurs');
    return true;
  }
}
