import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { REDIS_CLIENT, type RedisClient } from '../redis/redis.module.js';
import {
  IP_THROTTLER,
  LOGIN_RATE_LIMIT,
  RATE_LIMITED_MESSAGE,
  SUBJECT_THROTTLER,
} from './rate-limit.constants.js';
import { RedisThrottlerStorage } from './redis-throttler.storage.js';

/**
 * Configura `@nestjs/throttler` con los contadores en Redis. No registra un guard global: cada
 * ruta limitada declara el suyo con `@UseGuards`. Por defecto aplican los límites del login;
 * las demás rutas los ajustan con `@Throttle` y `@SkipThrottle`.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [REDIS_CLIENT],
      useFactory: (redis: RedisClient) => ({
        throttlers: [
          { name: IP_THROTTLER, ...LOGIN_RATE_LIMIT },
          { name: SUBJECT_THROTTLER, ...LOGIN_RATE_LIMIT },
        ],
        storage: new RedisThrottlerStorage(redis),
        errorMessage: RATE_LIMITED_MESSAGE,
      }),
    }),
  ],
})
export class RateLimitModule {}
