'use server';

import { redirect } from 'next/navigation';
import { apiErrorMessage } from '@/lib/api-result';
import { apiFetch } from '@/server/api';
import {
  authRequestHeaders,
  clearSessionCookies,
  ensureCsrfCookie,
  saveSessionCookies,
} from '@/server/auth-session';
import { currentPlanPath, requireHousehold } from '@/server/households';
import { failedAuthState, type AuthFormState } from './auth-form-state';

function readField(formData: FormData, name: string): string {
  const value = formData.get(name);

  return typeof value === 'string' ? value : '';
}

/** Guarda las cookies de la sesión recién abierta y lleva al plan de la semana del hogar. */
async function enterApp(response: Response): Promise<never> {
  await saveSessionCookies(response);

  redirect(currentPlanPath(await requireHousehold()));
}

export async function loginAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = readField(formData, 'email');
  const result = await apiFetch.POST('/api/auth/login', {
    // El contrato todavía declara los DTOs vacíos; la API valida el cuerpo.
    body: { email, password: readField(formData, 'password') } as never,
    headers: await authRequestHeaders(),
  });

  if (!result.response.ok) {
    return failedAuthState(result.error, 'No se pudo iniciar sesión', { email });
  }

  return enterApp(result.response);
}

export async function registerAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = readField(formData, 'email');
  const displayName = readField(formData, 'displayName');
  const result = await apiFetch.POST('/api/auth/register', {
    body: { email, displayName, password: readField(formData, 'password') } as never,
    headers: await authRequestHeaders(),
  });

  if (!result.response.ok) {
    return failedAuthState(result.error, 'No se pudo crear la cuenta', { email, displayName });
  }

  return enterApp(result.response);
}

export interface LogoutState {
  error: string | null;
}

/** Revoca la sesión de este dispositivo. */
export async function logoutAction(): Promise<LogoutState> {
  await ensureCsrfCookie();

  const result = await apiFetch.POST('/api/auth/logout');

  // Con un 401 la sesión de este navegador ya no sirve: basta con olvidarla.
  if (!result.response.ok && result.response.status !== 401) {
    return { error: apiErrorMessage(result.error, 'No se pudo cerrar la sesión') };
  }

  await clearSessionCookies();
  redirect('/login');
}

/** Revoca las sesiones de todos los dispositivos. */
export async function logoutAllAction(): Promise<LogoutState> {
  await ensureCsrfCookie();

  const result = await apiFetch.POST('/api/auth/logout-all');

  // Aquí un 401 sí es un fallo: las demás sesiones seguirían abiertas.
  if (!result.response.ok) {
    return { error: apiErrorMessage(result.error, 'No se pudieron cerrar las sesiones') };
  }

  await clearSessionCookies();
  redirect('/login');
}
