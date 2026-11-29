import 'server-only';

import { cookies, headers } from 'next/headers';
import { parseSetCookie } from '@/lib/set-cookie';
import { CSRF_COOKIE, FORWARDED_COOKIES } from './api';

const CSRF_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const FORWARDED_FOR_HEADER = 'x-forwarded-for';

/**
 * Prepara un login o un registro hechos desde el servidor.
 *
 * - Una visita nueva aún no tiene cookie CSRF porque no ha llamado a la API: se crea aquí y
 *   `apiFetch` la envía como doble submit. El navegador la conserva para sus mutaciones.
 * - Devuelve la IP del cliente para que la API limite los intentos por persona y no por el
 *   servidor de Next. La API solo la acepta desde la red de `TRUST_PROXY`.
 */
export async function authRequestHeaders(): Promise<Record<string, string>> {
  const incoming = await headers();
  const cookieStore = await cookies();

  if (!cookieStore.get(CSRF_COOKIE)?.value) {
    cookieStore.set(CSRF_COOKIE, crypto.randomUUID(), {
      path: '/',
      sameSite: 'lax',
      secure: incoming.get('x-forwarded-proto') === 'https',
      maxAge: CSRF_MAX_AGE_SECONDS,
    });
  }

  const forwardedFor = incoming.get(FORWARDED_FOR_HEADER);

  return forwardedFor === null ? {} : { [FORWARDED_FOR_HEADER]: forwardedFor };
}

/** Copia al navegador las cookies de sesión de la respuesta, con sus atributos. */
export async function saveSessionCookies(response: Response): Promise<void> {
  const cookieStore = await cookies();
  const sessionCookies: readonly string[] = FORWARDED_COOKIES;

  for (const header of response.headers.getSetCookie()) {
    const cookie = parseSetCookie(header);

    if (cookie !== null && sessionCookies.includes(cookie.name)) {
      cookieStore.set(cookie.name, cookie.value, cookie.options);
    }
  }
}
