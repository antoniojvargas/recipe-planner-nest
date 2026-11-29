import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { toResponseDto } from '../common/response.js';
import { appConfig, type AppConfig } from '../config/index.js';
import {
  IP_THROTTLER,
  REFRESH_RATE_LIMIT,
  SUBJECT_THROTTLER,
} from '../rate-limit/rate-limit.constants.js';
import { RateLimitGuard } from '../rate-limit/rate-limit.guard.js';
import { AuthService } from './auth.service.js';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from './auth.constants.js';
import { AuthResponse, type IssuedSession } from './auth.types.js';
import { CurrentUser, type AuthenticatedUser } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { RefreshRateLimitGuard } from './guards/refresh-rate-limit.guard.js';
import { loginEmailTracker } from './login-email.tracker.js';
import { clearSessionCookies, setSessionCookies } from './session-cookies.js';

/**
 * Rutas de sesión. Solo validan el cuerpo, delegan en `AuthService` y publican las cookies;
 * ningún token se devuelve en el cuerpo.
 */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(appConfig.KEY) private readonly config: AppConfig,
  ) {}

  /** Crea la cuenta y deja la sesión abierta en las mismas cookies que el login. */
  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const session = await this.authService.register(dto);
    this.writeSessionCookies(reply, session);

    return toResponseDto(AuthResponse, { user: session.user });
  }

  /** Limitado por IP y por email para frenar la fuerza bruta. */
  @Public()
  @UseGuards(RateLimitGuard)
  @Throttle({ [SUBJECT_THROTTLER]: { getTracker: loginEmailTracker } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const session = await this.authService.login(dto);
    this.writeSessionCookies(reply, session);

    return toResponseDto(AuthResponse, { user: session.user });
  }

  /**
   * Rota el refresh token y devuelve solo cookies nuevas. La cookie viaja a todo el host
   * (`Path=/`) para que el middleware de Next pueda refrescar una navegación antes de
   * renderizarla; este es el único endpoint que la lee y ningún otro controlador la consume.
   */
  @Public()
  @UseGuards(RefreshRateLimitGuard)
  @SkipThrottle({ [IP_THROTTLER]: true })
  @Throttle({ [SUBJECT_THROTTLER]: REFRESH_RATE_LIMIT })
  @Post('refresh')
  @HttpCode(HttpStatus.NO_CONTENT)
  async refresh(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    const tokens = await this.authService.refresh(request.cookies[REFRESH_TOKEN_COOKIE]);
    this.writeSessionCookies(reply, tokens);
  }

  /**
   * Revoca la familia actual. Solo borra las cookies si la revocación funcionó: en un 401
   * el cliente conserva el refresh token para reintentar con un access token nuevo.
   */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.authService.logout(request.cookies[ACCESS_TOKEN_COOKIE]);
    this.clearSessionCookies(reply);
  }

  /** Revoca todas las sesiones del usuario y borra las cookies de este dispositivo. */
  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.authService.logoutAll(request.cookies[ACCESS_TOKEN_COOKIE]);
    this.clearSessionCookies(reply);
  }

  /** Devuelve el perfil público del usuario autenticado. */
  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser): Promise<AuthResponse> {
    return this.authService.me(user.id);
  }

  private writeSessionCookies(
    reply: FastifyReply,
    session: Pick<IssuedSession, 'accessToken' | 'refreshToken'>,
  ): void {
    setSessionCookies(reply, session, { secure: this.config.env === 'production' });
  }

  private clearSessionCookies(reply: FastifyReply): void {
    clearSessionCookies(reply, { secure: this.config.env === 'production' });
  }
}
