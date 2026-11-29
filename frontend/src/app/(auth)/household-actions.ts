'use server';

import { redirect } from 'next/navigation';
import { apiErrorMessage } from '@/lib/api-result';
import { apiFetch } from '@/server/api';
import { ensureCsrfCookie } from '@/server/auth-session';
import {
  currentPlanPath,
  listHouseholds,
  requireHousehold,
  setActiveHousehold,
  type HouseholdSummary,
} from '@/server/households';
import { failedAuthState, type AuthFormState } from './auth-form-state';

export interface InviteState {
  invite: { code: string; expiresAt: string } | null;
  error: string | null;
}

function readField(formData: FormData, name: string): string {
  const value = formData.get(name);

  return typeof value === 'string' ? value : '';
}

/** Deja activo el hogar recién creado o aceptado y lleva a su plan. */
async function enterHousehold(household: HouseholdSummary): Promise<never> {
  await setActiveHousehold(household.id);
  redirect(currentPlanPath(household));
}

export async function createHouseholdAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const name = readField(formData, 'name');

  await ensureCsrfCookie();
  const result = await apiFetch.POST('/api/households', { body: { name } as never });

  if (result.response.status === 401) {
    redirect('/login');
  }

  if (!result.response.ok) {
    return failedAuthState(result.error, 'No se pudo crear el hogar', { name });
  }

  return enterHousehold(result.data as unknown as HouseholdSummary);
}

export async function joinHouseholdAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const code = readField(formData, 'code');

  await ensureCsrfCookie();
  const result = await apiFetch.POST('/api/households/join', { body: { code } as never });

  if (result.response.status === 401) {
    redirect('/login');
  }

  if (!result.response.ok) {
    return failedAuthState(result.error, 'No se pudo unir al hogar', { code });
  }

  return enterHousehold(result.data as unknown as HouseholdSummary);
}

export async function selectHouseholdAction(formData: FormData): Promise<void> {
  const householdId = readField(formData, 'householdId');
  const households = await listHouseholds();

  if (households.some((household) => household.id === householdId)) {
    await setActiveHousehold(householdId);
  }
}

/** Genera un código para el hogar activo. Sustituye al anterior. */
export async function createInviteAction(): Promise<InviteState> {
  await ensureCsrfCookie();

  const { id } = await requireHousehold();
  const result = await apiFetch.POST('/api/households/{id}/invite', {
    params: { path: { id } },
  });

  if (result.response.status === 401) {
    redirect('/login');
  }

  if (!result.response.ok) {
    return { invite: null, error: apiErrorMessage(result.error, 'No se pudo generar el código') };
  }

  return { invite: result.data as unknown as InviteState['invite'], error: null };
}
