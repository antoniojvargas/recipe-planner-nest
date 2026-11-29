import { Inject, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { RateLimitGuard } from '../../rate-limit/rate-limit.guard.js';
import { REFRESH_TOKEN_COOKIE } from '../auth.constants.js';
import { hashRefreshToken } from '../auth-tokens.service.js';
import { RefreshSessionsRepository } from '../refresh-sessions.repository.js';

/**
 * Cuenta los refresh por familia y no por IP: el middleware de Next refresca desde el
 * servidor, así que muchas personas comparten IP, y el token cambia en cada rotación. Un
 * token ausente o desconocido se cuenta por IP.
 */
@Injectable()
export class RefreshRateLimitGuard extends RateLimitGuard {
  @Inject(RefreshSessionsRepository)
  private readonly refreshSessions!: RefreshSessionsRepository;

  protected override async getTracker(request: Record<string, unknown>): Promise<string> {
    const token = (request as unknown as FastifyRequest).cookies[REFRESH_TOKEN_COOKIE];

    if (token !== undefined && token !== '') {
      const familyId = await this.refreshSessions.findFamilyId(hashRefreshToken(token));

      if (familyId !== null) {
        return `family:${familyId}`;
      }
    }

    return `ip:${await super.getTracker(request)}`;
  }
}
