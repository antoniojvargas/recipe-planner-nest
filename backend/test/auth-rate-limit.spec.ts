import './setup-env.js';
import 'reflect-metadata';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test, type TestingModule } from '@nestjs/testing';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import type { FastifyInstance } from 'fastify';
import type { ErrorResponse } from '@recipe-planner/contracts';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { RefreshSessionsRepository } from '../src/auth/refresh-sessions.repository.js';
import { trustProxyOptions } from '../src/config/trust-proxy.js';
import { HouseholdsRepository } from '../src/households/households.repository.js';
import { LOGIN_RATE_LIMIT, REFRESH_RATE_LIMIT } from '../src/rate-limit/rate-limit.constants.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { withFakeInfra } from './support/fake-infra.js';
import { InMemoryHouseholdsRepository } from './support/in-memory-households.repository.js';
import { InMemoryRefreshSessionsRepository } from './support/in-memory-refresh-sessions.repository.js';
import { InMemoryUsersRepository } from './support/in-memory-users.repository.js';

const ORIGIN = 'http://localhost:3001';
const CSRF_TOKEN = 'rate-limit-csrf-token';
const PASSWORD = 'Correcta123';
/** Par dentro de la red de Caddy: su `X-Forwarded-For` fija la IP del cliente. */
const PROXY_IP = '172.18.0.2';

describe('Límite de peticiones en autenticación', () => {
  let app: NestFastifyApplication;
  let fastify: FastifyInstance;
  let storage: ThrottlerStorageService;
  let lastIp = 0;

  /** Cada llamada devuelve una IP sin usar, para aislar el límite que se está probando. */
  const freshIp = () => `203.0.113.${String((lastIp += 1))}`;

  const post = (
    url: string,
    { ip, payload, cookie }: { ip: string; payload?: object; cookie?: string },
  ) =>
    fastify.inject({
      method: 'POST',
      url,
      remoteAddress: PROXY_IP,
      headers: {
        origin: ORIGIN,
        'x-csrf-token': CSRF_TOKEN,
        'x-forwarded-for': ip,
        cookie: [`csrf_token=${CSRF_TOKEN}`, ...(cookie === undefined ? [] : [cookie])].join('; '),
      },
      ...(payload === undefined ? {} : { payload }),
    });

  const login = (email: string, ip: string, password = 'incorrecta') =>
    post('/api/auth/login', { ip, payload: { email, password } });

  async function register(email: string): Promise<string> {
    const response = await post('/api/auth/register', {
      ip: freshIp(),
      payload: { email, password: PASSWORD, displayName: 'Ana' },
    });

    expect(response.statusCode).toBe(201);

    return refreshCookie(response);
  }

  function refreshCookie(response: { cookies: { name: string; value: string }[] }): string {
    const cookie = response.cookies.find((item) => item.name === 'refresh_token');

    return `refresh_token=${cookie?.value ?? ''}`;
  }

  beforeAll(async () => {
    storage = new ThrottlerStorageService();

    const moduleFixture: TestingModule = await withFakeInfra(
      Test.createTestingModule({ imports: [AppModule] }),
    )
      .overrideProvider(UsersRepository)
      .useValue(new InMemoryUsersRepository())
      .overrideProvider(HouseholdsRepository)
      .useValue(new InMemoryHouseholdsRepository())
      .overrideProvider(RefreshSessionsRepository)
      .useValue(new InMemoryRefreshSessionsRepository())
      // La lógica de Redis se prueba aparte, contra un Redis real.
      .overrideProvider(ThrottlerStorage)
      .useValue(storage)
      .compile();

    app = moduleFixture.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(trustProxyOptions()),
    );
    await configureApp(app);
    await app.init();
    fastify = app.getHttpAdapter().getInstance();
    await fastify.ready();
  });

  afterAll(async () => {
    storage.onApplicationShutdown();
    await app.close();
  });

  it('bloquea el login por IP aunque cambie el email', async () => {
    const ip = freshIp();

    for (let attempt = 0; attempt < LOGIN_RATE_LIMIT.limit; attempt += 1) {
      const response = await login(`ip-${String(attempt)}@example.com`, ip);

      expect(response.statusCode).toBe(401);
    }

    const blocked = await login('ip-otro@example.com', ip);

    expect(blocked.statusCode).toBe(429);
    expect(blocked.json<ErrorResponse>().error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect((await login('ip-otro@example.com', freshIp())).statusCode).toBe(401);
  });

  it('bloquea el login por email aunque cambien la IP y las mayúsculas', async () => {
    await register('victima@example.com');

    for (let attempt = 0; attempt < LOGIN_RATE_LIMIT.limit; attempt += 1) {
      expect((await login('victima@example.com', freshIp())).statusCode).toBe(401);
    }

    const blocked = await login('  Victima@Example.com ', freshIp(), PASSWORD);

    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('limita el refresh por familia, sin el límite por IP ni afectar a otras sesiones', async () => {
    const ip = freshIp();
    let cookie = await register('refresco@example.com');
    const other = await register('otra@example.com');

    for (let attempt = 0; attempt < REFRESH_RATE_LIMIT.limit; attempt += 1) {
      const response = await post('/api/auth/refresh', { ip, cookie });

      expect(response.statusCode).toBe(204);
      cookie = refreshCookie(response);
    }

    // Cambiar de IP no abre otro cupo: cuenta la familia.
    const blocked = await post('/api/auth/refresh', { ip: freshIp(), cookie });

    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect((await post('/api/auth/refresh', { ip, cookie: other })).statusCode).toBe(204);
  });
});
