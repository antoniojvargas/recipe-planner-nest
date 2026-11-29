'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { currentWeekStart } from '@/lib/week';
import { apiFetch } from '@/server/api';
import { authRequestHeaders, saveSessionCookies } from '@/server/auth-session';
import { requireHousehold } from '@/server/households';
import { failedAuthState, type AuthFormState } from './auth-form-state';

const API_BASE = '/api/auth';

function readField(formData: FormData, name: string): string {
  const value = formData.get(name);

  return typeof value === 'string' ? value : '';
}

/** Guarda las cookies de la sesión recién abierta y lleva al plan de la semana del hogar. */
async function enterApp(response: Response): Promise<never> {
  await saveSessionCookies(response);

  const household = await requireHousehold();

  redirect(`/plan/${currentWeekStart(new Date(), household.timeZone)}`);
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

export async function logoutAction(
  prevState: {
    status: 'idle' | 'pending' | 'success' | 'error';
  },
  formData: FormData,
) {
  const response = await fetch(`${API_BASE}/logout`, {
    method: 'POST',
    credentials: 'include',
  });

  const data = await response.json();

  if (!response.ok) {
    return {
      status: 'error',
      message: data.error?.message || 'Error al cerrar sesión',
    };
  }

  // Cerrar sesión: borrar las cookies de sesión
  const cookieStore = await cookies();
  cookieStore.set('access_token', '', { path: '/', maxAge: 0 });
  cookieStore.set('refresh_token', '', { path: '/', maxAge: 0 });
  cookieStore.set('csrf_token', '', { path: '/', maxAge: 0 });

  redirect('/auth/login');
}

export async function logoutAllAction(
  prevState: {
    status: 'idle' | 'pending' | 'success' | 'error';
  },
  formData: FormData,
) {
  const response = await fetch(`${API_BASE}/logout-all`, {
    method: 'POST',
    credentials: 'include',
  });

  const data = await response.json();

  if (!response.ok) {
    return {
      status: 'error',
      message: data.error?.message || 'Error al cerrar todas las sesiones',
    };
  }

  // Cerrar todas las sesiones: borrar las cookies de sesión
  const cookieStore = await cookies();
  cookieStore.set('access_token', '', { path: '/', maxAge: 0 });
  cookieStore.set('refresh_token', '', { path: '/', maxAge: 0 });
  cookieStore.set('csrf_token', '', { path: '/', maxAge: 0 });

  redirect('/auth/login');
}
