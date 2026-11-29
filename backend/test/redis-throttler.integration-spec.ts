import { setTimeout as sleep } from 'node:timers/promises';
import { Redis } from 'ioredis';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { RedisThrottlerStorage } from '../src/rate-limit/redis-throttler.storage.js';

describe('RedisThrottlerStorage (integración)', () => {
  let container: StartedTestContainer;
  let redis: Redis;
  let storage: RedisThrottlerStorage;

  beforeAll(async () => {
    container = await new GenericContainer('redis:7-alpine').withExposedPorts(6379).start();
    redis = new Redis(container.getMappedPort(6379), container.getHost());
    storage = new RedisThrottlerStorage(redis);
  });

  afterAll(async () => {
    await redis.quit();
    await container.stop();
  });

  it('permite hasta el límite, bloquea después y vuelve a abrir al caducar', async () => {
    const hit = () => storage.increment('ventana', 1_000, 2, 1_000);

    expect(await hit()).toMatchObject({ totalHits: 1, isBlocked: false });
    expect(await hit()).toMatchObject({ totalHits: 2, isBlocked: false });
    expect(await hit()).toMatchObject({ isBlocked: true, timeToBlockExpire: 1 });
    expect(await hit()).toMatchObject({ isBlocked: true });

    await sleep(1_100);

    expect(await hit()).toMatchObject({ totalHits: 1, isBlocked: false });
  });

  it('cuenta sin perder peticiones concurrentes', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => storage.increment('carrera', 10_000, 5, 10_000)),
    );

    expect(results.filter((result) => !result.isBlocked)).toHaveLength(5);
  });

  it('mantiene contadores independientes por clave', async () => {
    await storage.increment('una', 10_000, 1, 10_000);
    await storage.increment('una', 10_000, 1, 10_000);

    expect(await storage.increment('otra', 10_000, 1, 10_000)).toMatchObject({ isBlocked: false });
  });
});
