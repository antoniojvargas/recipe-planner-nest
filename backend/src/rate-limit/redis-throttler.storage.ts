import type { ThrottlerStorage } from '@nestjs/throttler';
import type { RedisClient } from '../redis/redis.module.js';

const KEY_PREFIX = 'throttle';

/**
 * Ventana fija con bloqueo, en un script para que contar y bloquear sean atómicos entre
 * réplicas. Devuelve `{ peticiones, ms de ventana, bloqueado, ms de bloqueo }`.
 */
const INCREMENT_SCRIPT = `
local ttl, limit, blockDuration = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local blockedFor = redis.call('PTTL', KEYS[2])
if blockedFor > 0 then
  return { limit + 1, blockedFor, 1, blockedFor }
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
  redis.call('PEXPIRE', KEYS[1], ttl)
end
if hits > limit then
  redis.call('SET', KEYS[2], 1, 'PX', blockDuration)
  redis.call('DEL', KEYS[1])
  return { hits, blockDuration, 1, blockDuration }
end
return { hits, redis.call('PTTL', KEYS[1]), 0, 0 }
`;

type ThrottlerRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

const toSeconds = (milliseconds: number): number => Math.ceil(milliseconds / 1_000);

/**
 * Contadores del throttler en Redis: el límite es global aunque haya varias réplicas de la API.
 * Si Redis no responde, el error se propaga y la ruta limitada falla en lugar de quedar abierta.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redis: Pick<RedisClient, 'eval'>) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
  ): Promise<ThrottlerRecord> {
    const [totalHits, windowMs, blocked, blockedMs] = (await this.redis.eval(
      INCREMENT_SCRIPT,
      2,
      `${KEY_PREFIX}:${key}:hits`,
      `${KEY_PREFIX}:${key}:block`,
      ttl,
      limit,
      blockDuration,
    )) as [number, number, number, number];

    return {
      totalHits,
      timeToExpire: toSeconds(windowMs),
      isBlocked: blocked === 1,
      timeToBlockExpire: toSeconds(blockedMs),
    };
  }
}
