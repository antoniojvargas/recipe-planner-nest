import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logoutAction, logoutAllAction } from '@/app/(auth)/actions';
import { EMPTY_AUTH_FORM_STATE } from '@/app/(auth)/auth-form-state';
import {
  createInviteAction,
  joinHouseholdAction,
  selectHouseholdAction,
} from '@/app/(auth)/household-actions';
import { requireCurrentUser } from '@/server/auth';
import { requireHousehold } from '@/server/households';

const { jar, redirectMock } = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`redirect:${url}`);
  }),
}));

vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = jar.get(name);

        return value === undefined ? undefined : { name, value };
      },
      set: (name: string, value: string) => jar.set(name, value),
      delete: (name: string) => jar.delete(name),
    }),
  headers: () => Promise.resolve({ get: () => null }),
}));

vi.mock('next/navigation', () => ({ redirect: redirectMock }));

const households = [
  { id: 'propio', name: 'Mi casa', timeZone: 'UTC', members: [] },
  { id: 'ajeno', name: 'Otra casa', timeZone: 'UTC', members: [] },
];

const requests: Request[] = [];

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** La lista de hogares responde siempre igual; el resto de rutas, lo que pida la prueba. */
function stubApi(response: () => Response): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) => {
      requests.push(request.clone());

      return Promise.resolve(
        request.method === 'GET' && request.url.endsWith('/api/households')
          ? json(200, households)
          : response(),
      );
    }),
  );
}

const apiError = (status: number, message: string) => () =>
  json(status, { error: { code: 'X', message, details: [] } });

function openSession(): void {
  jar.set('access_token', 'access');
  jar.set('refresh_token', 'refresh');
  jar.set('csrf_token', 'csrf');
  jar.set('household_id', 'ajeno');
}

beforeEach(() => {
  jar.clear();
  requests.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
  redirectMock.mockClear();
});

describe('hogar activo', () => {
  it('usa el elegido', async () => {
    jar.set('household_id', 'ajeno');
    stubApi(apiError(500, 'sin uso'));

    await expect(requireHousehold()).resolves.toMatchObject({ id: 'ajeno' });
  });

  it('ignora una elección de un hogar al que no pertenece', async () => {
    jar.set('household_id', 'de-otra-persona');
    stubApi(apiError(500, 'sin uso'));

    await expect(requireHousehold()).resolves.toMatchObject({ id: 'propio' });
  });

  it('solo guarda hogares propios al seleccionar', async () => {
    stubApi(apiError(500, 'sin uso'));
    const data = new FormData();

    data.set('householdId', 'de-otra-persona');
    await selectHouseholdAction(data);
    expect(jar.has('household_id')).toBe(false);

    data.set('householdId', 'ajeno');
    await selectHouseholdAction(data);
    expect(jar.get('household_id')).toBe('ajeno');
  });

  it('al unirse deja activo el hogar nuevo y envía el CSRF', async () => {
    stubApi(() => json(200, households[1]));
    const data = new FormData();
    data.set('code', 'ABCD2345');

    await expect(joinHouseholdAction(EMPTY_AUTH_FORM_STATE, data)).rejects.toThrow(
      'redirect:/plan/',
    );

    expect(jar.get('household_id')).toBe('ajeno');
    expect(requests[0]?.headers.get('x-csrf-token')).toBe(jar.get('csrf_token'));
  });

  it('conserva el código y muestra el error de la API', async () => {
    stubApi(apiError(404, 'El código no es válido'));
    const data = new FormData();
    data.set('code', 'ABCD2345');

    await expect(joinHouseholdAction(EMPTY_AUTH_FORM_STATE, data)).resolves.toEqual({
      values: { code: 'ABCD2345' },
      formError: 'El código no es válido',
      fieldErrors: {},
    });
  });

  it('genera la invitación del hogar activo', async () => {
    jar.set('household_id', 'ajeno');
    const invite = { code: 'ABCD2345', expiresAt: '2026-12-01T00:00:00.000Z' };
    stubApi(() => json(201, invite));

    await expect(createInviteAction()).resolves.toEqual({ invite, error: null });
    expect(requests.at(-1)?.url).toContain('/api/households/ajeno/invite');
  });
});

describe('perfil de la sesión', () => {
  it('lee el usuario del sobre `{ user }` de la API', async () => {
    const user = { id: 'u1', email: 'ana@example.com', displayName: 'Ana' };
    stubApi(() => json(200, { user }));

    await expect(requireCurrentUser()).resolves.toEqual(user);
  });
});

describe('cierre de sesión', () => {
  it('revoca en la API y borra todas las cookies', async () => {
    openSession();
    stubApi(() => new Response(null, { status: 204 }));

    await expect(logoutAction()).rejects.toThrow('redirect:/login');

    expect(requests[0]?.url).toContain('/api/auth/logout');
    expect(requests[0]?.headers.get('x-csrf-token')).toBe('csrf');
    expect([...jar.keys()]).toEqual([]);
  });

  it('con un 401 olvida la sesión de este navegador', async () => {
    openSession();
    stubApi(apiError(401, 'Sesión no válida'));

    await expect(logoutAction()).rejects.toThrow('redirect:/login');
    expect([...jar.keys()]).toEqual([]);
  });

  it('si la API falla conserva las cookies y avisa', async () => {
    openSession();
    stubApi(apiError(503, 'No disponible'));

    await expect(logoutAction()).resolves.toEqual({ error: 'No disponible' });
    expect(jar.has('refresh_token')).toBe(true);
  });

  it('cerrar todas no da por hecho un 401', async () => {
    openSession();
    stubApi(apiError(401, 'La sesión ha caducado'));

    await expect(logoutAllAction()).resolves.toEqual({ error: 'La sesión ha caducado' });
    expect(jar.has('refresh_token')).toBe(true);
    expect(redirectMock).not.toHaveBeenCalled();
  });
});
