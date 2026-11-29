import 'server-only';

import { cookies, headers } from 'next/headers';
import { parseSetCookie } from '@/lib/set-cookie';
import { CSRF_COOKIE, FORWARDED_COOKIES } from './api';
import { ACTIVE_HOUSEHOLD_COOKIE } from './households';

const CSRF_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const FORWARDED_FOR_HEADER = 'x-forwarded-for';

/**
 * Crea la cookie CSRF si falta, para que `apiFetch` la envíe como doble submit en una mutación.
 * Una visita nueva aún no la tiene porque no ha llamado a la API, y en una sesión larga puede
 * haber caducado. El navegador la conserva para sus propias mutaciones.
 */
export async function ensureCsrfCookie(): Promise<void> {
  const cookieStore = await cookies();

  if (cookieStore.get(CSRF_COOKIE)?.value) {
    return;
  }

  const incoming = await headers();

  cookieStore.set(CSRF_COOKIE, crypto.randomUUID(), {
    path: '/',
    sameSite: 'lax',
    secure: incoming.get('x-forwarded-proto') === 'https',
    maxAge: CSRF_MAX_AGE_SECONDS,
  });
}

/**
 * Prepara un login o un registro hechos desde el servidor.
 *
 * Devuelve la IP del cliente para que la API limite los intentos por persona y no por el
 * servidor de Next. La API solo la acepta desde la red de `TRUST_PROXY`.
 */
export async function authRequestHeaders(): Promise<Record<string, string>> {
  await ensureCsrfCookie();

  const incoming = await headers();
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

/** Olvida la sesión en este navegador, incluida la elección de hogar. */
export async function clearSessionCookies(): Promise<void> {
  const cookieStore = await cookies();

  for (const name of [...FORWARDED_COOKIES, ACTIVE_HOUSEHOLD_COOKIE]) {
    cookieStore.delete(name);
  }
}
