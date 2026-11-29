import { Injectable, type ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';

/**
 * `ThrottlerGuard` con la cabecera estándar `Retry-After`. Con throttlers con nombre la
 * librería solo escribe variantes con sufijo (`Retry-After-ip`).
 */
@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    const { res } = this.getRequestResponse(context);

    this.setResponseHeader(res, 'Retry-After', detail.timeToBlockExpire);

    await super.throwThrottlingException(context, detail);
  }
}
