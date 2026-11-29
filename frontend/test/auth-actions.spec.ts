import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loginAction, registerAction } from '@/app/(auth)/actions';
import { EMPTY_AUTH_FORM_STATE } from '@/app/(auth)/auth-form-state';
import { currentWeekStart } from '@/lib/week';

const { jar, incoming, redirectMock } = vi.hoisted(() => ({
  jar: new Map<string, { value: string; options: Record<string, unknown> }>(),
  incoming: new Map<string, string>(),
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`redirect:${url}`);
  }),
}));

vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const cookie = jar.get(name);

        return cookie === undefined ? undefined : { name, value: cookie.value };
      },
      set: (name: string, value: string, options: Record<string, unknown>) => {
        jar.set(name, { value, options });
      },
    }),
  headers: () => Promise.resolve({ get: (name: string) => incoming.get(name) ?? null }),
}));

vi.mock('next/navigation', () => ({ redirect: redirectMock }));

function json(status: number, body: unknown, setCookies: string[] = []): Response {
  const headers = new Headers({ 'content-type': 'application/json' });

  for (const cookie of setCookies) {
    headers.append('set-cookie', cookie);
  }

  return new Response(JSON.stringify(body), { status, headers });
}

const SESSION_COOKIES = [
  'access_token=nuevo-access; Max-Age=900; Path=/; HttpOnly; SameSite=Lax',
  'refresh_token=nuevo-refresh; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax',
];

function formData(values: Record<string, string>): FormData {
  const data = new FormData();

  for (const [name, value] of Object.entries(values)) {
    data.set(name, value);
  }

  return data;
}

const requests: Request[] = [];

function stubApi(authResponse: Response): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) => {
      requests.push(request.clone());

      return Promise.resolve(
        request.url.endsWith('/api/households')
          ? json(200, [{ id: 'h1', name: 'Casa', timeZone: 'UTC', members: [] }])
          : authResponse,
      );
    }),
  );
}

const credentials = { email: 'ana@example.com', password: 'Recetas123!' };

beforeEach(() => {
  jar.clear();
  incoming.clear();
  requests.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
  redirectMock.mockClear();
});

describe('loginAction', () => {
  it('envía las credenciales con CSRF, Origin y la IP del cliente', async () => {
    incoming.set('x-forwarded-for', '203.0.113.7');
    stubApi(json(200, { user: {} }, SESSION_COOKIES));

    await expect(loginAction(EMPTY_AUTH_FORM_STATE, formData(credentials))).rejects.toThrow(
      'redirect:',
    );

    const [login] = requests;
    const csrf = jar.get('csrf_token')?.value ?? '';

    expect(csrf).not.toBe('');
    expect(login?.headers.get('x-csrf-token')).toBe(csrf);
    expect(login?.headers.get('cookie')).toContain(`csrf_token=${csrf}`);
    expect(login?.headers.get('origin')).toBe('http://localhost:3001');
    expect(login?.headers.get('x-forwarded-for')).toBe('203.0.113.7');
    await expect(login?.json()).resolves.toEqual(credentials);
  });

  it('guarda las cookies con sus atributos y lleva al plan de la semana', async () => {
    stubApi(json(200, { user: {} }, SESSION_COOKIES));

    await expect(loginAction(EMPTY_AUTH_FORM_STATE, formData(credentials))).rejects.toThrow(
      `redirect:/plan/${currentWeekStart(new Date(), 'UTC')}`,
    );

    expect(jar.get('access_token')).toEqual({
      value: 'nuevo-access',
      options: { path: '/', maxAge: 900, httpOnly: true, sameSite: 'lax' },
    });
    expect(jar.get('refresh_token')?.value).toBe('nuevo-refresh');
    // La petición siguiente ya viaja autenticada.
    expect(requests[1]?.headers.get('cookie')).toContain('access_token=nuevo-access');
  });

  it('conserva el email y muestra el mensaje de la API, sin devolver la contraseña', async () => {
    stubApi(
      json(401, {
        error: { code: 'UNAUTHORIZED', message: 'Email o contraseña incorrectos', details: [] },
      }),
    );

    const state = await loginAction(EMPTY_AUTH_FORM_STATE, formData(credentials));

    expect(state).toEqual({
      values: { email: credentials.email },
      formError: 'Email o contraseña incorrectos',
      fieldErrors: {},
    });
    expect(jar.has('access_token')).toBe(false);
    expect(redirectMock).not.toHaveBeenCalled();
  });
});

describe('registerAction', () => {
  it('asigna cada error de validación a su campo', async () => {
    stubApi(
      json(400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Hay errores de validación en la petición',
          details: [{ field: 'password', message: 'La contraseña es corta' }],
        },
      }),
    );

    const state = await registerAction(
      EMPTY_AUTH_FORM_STATE,
      formData({ ...credentials, displayName: 'Ana' }),
    );

    expect(state).toEqual({
      values: { email: credentials.email, displayName: 'Ana' },
      formError: null,
      fieldErrors: { password: 'La contraseña es corta' },
    });
  });

  it('abre la sesión tras crear la cuenta', async () => {
    stubApi(json(201, { user: {} }, SESSION_COOKIES));

    await expect(
      registerAction(EMPTY_AUTH_FORM_STATE, formData({ ...credentials, displayName: 'Ana' })),
    ).rejects.toThrow('redirect:/plan/');

    await expect(requests[0]?.json()).resolves.toEqual({ ...credentials, displayName: 'Ana' });
    expect(jar.get('access_token')?.value).toBe('nuevo-access');
  });
});
