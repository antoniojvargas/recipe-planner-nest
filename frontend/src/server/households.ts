import 'server-only';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { unwrapApiResult } from '@/lib/api-result';
import { currentWeekStart } from '@/lib/week';
import { apiFetch } from './api';

/** Recuerda qué hogar eligió la persona; solo vale si sigue siendo miembro. */
export const ACTIVE_HOUSEHOLD_COOKIE = 'household_id';

const ACTIVE_HOUSEHOLD_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/** Miembro del hogar tal como lo necesita la app para mostrar la autoría. */
export interface HouseholdMemberSummary {
  userId: string;
  displayName: string;
  role: 'owner' | 'member';
}

/** Hogar tal como lo necesita la app para elegir el contexto activo. */
export interface HouseholdSummary {
  id: string;
  name: string;
  /** Zona IANA del hogar: decide qué semana es "esta semana" en el plan y la compra. */
  timeZone: string;
  members: HouseholdMemberSummary[];
}

/** Hogares de la sesión. */
export async function listHouseholds(): Promise<HouseholdSummary[]> {
  const result = await apiFetch.GET('/api/households');

  if (result.response.status === 401) {
    // La sesión ya no vale: el middleware no pudo renovarla y la API la rechaza.
    redirect('/login');
  }

  return unwrapApiResult<HouseholdSummary[]>(
    result,
    'No se pudieron cargar los hogares de la sesión',
  );
}

/**
 * Hogar activo de la app: el elegido y, si no hay elección o ya no pertenece a la persona, el
 * primero. Cuando no hay ninguno se manda a crear uno: el plan no se puede pintar sin hogar.
 */
export async function requireHousehold(): Promise<HouseholdSummary> {
  const households = await listHouseholds();
  const activeId = (await cookies()).get(ACTIVE_HOUSEHOLD_COOKIE)?.value;
  const household = households.find((item) => item.id === activeId) ?? households[0];

  if (household === undefined) {
    redirect('/create-household');
  }

  return household;
}

/** Solo desde una Server Action: un Server Component no puede escribir cookies. */
export async function setActiveHousehold(householdId: string): Promise<void> {
  (await cookies()).set(ACTIVE_HOUSEHOLD_COOKIE, householdId, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: ACTIVE_HOUSEHOLD_MAX_AGE_SECONDS,
  });
}

/** Ruta del plan de la semana actual en la zona del hogar. */
export function currentPlanPath(household: HouseholdSummary): string {
  return `/plan/${currentWeekStart(new Date(), household.timeZone)}`;
}
