import type { Metadata } from 'next';
import Link from 'next/link';
import { CreateHouseholdForm } from '@/app/(auth)/create-household/create-household-form';
import { selectHouseholdAction } from '@/app/(auth)/household-actions';
import { JoinHouseholdForm } from '@/app/(auth)/join/join-household-form';
import { requireCurrentUser } from '@/server/auth';
import { currentPlanPath, listHouseholds, requireHousehold } from '@/server/households';
import { InviteForm } from './invite-form';
import { LogoutButtons } from './logout-buttons';

export const metadata: Metadata = { title: 'Hogar y sesión' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const [active, households, currentUser] = await Promise.all([
    requireHousehold(),
    listHouseholds(),
    requireCurrentUser(),
  ]);
  const isOwner = active.members.some(
    (member) => member.userId === currentUser.id && member.role === 'owner',
  );

  return (
    <main className="mx-auto max-w-md space-y-8 p-4">
      <div>
        <h1 className="text-2xl font-bold">Hogar y sesión</h1>
        <Link
          href={currentPlanPath(active)}
          className="inline-flex min-h-11 items-center text-basil-700 underline"
        >
          Volver al plan
        </Link>
      </div>

      <section aria-labelledby="households-title" className="space-y-3">
        <h2 id="households-title" className="text-lg font-semibold">
          Tus hogares
        </h2>
        <ul className="space-y-2">
          {households.map((household) => (
            <li key={household.id} className="flex min-h-11 items-center justify-between gap-3">
              <span>{household.name}</span>
              {household.id === active.id ? (
                <span className="text-sm font-medium text-basil-700">Activo</span>
              ) : (
                <form action={selectHouseholdAction}>
                  <input type="hidden" name="householdId" value={household.id} />
                  <button
                    type="submit"
                    aria-label={`Usar ${household.name}`}
                    className="min-h-11 rounded-md border border-basil-600 px-3 text-sm font-medium text-basil-700"
                  >
                    Usar
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="members-title" className="space-y-3">
        <h2 id="members-title" className="text-lg font-semibold">
          Miembros de {active.name}
        </h2>
        <ul>
          {active.members.map((member) => (
            <li key={member.userId}>
              {member.displayName}
              {member.role === 'owner' ? ' (propietario)' : ''}
            </li>
          ))}
        </ul>
        {isOwner ? (
          // La clave descarta el código mostrado al cambiar de hogar.
          <InviteForm key={active.id} timeZone={active.timeZone} />
        ) : (
          <p className="text-sm text-gray-600">Solo quien es propietario puede invitar.</p>
        )}
      </section>

      <section aria-labelledby="join-title" className="space-y-3">
        <h2 id="join-title" className="text-lg font-semibold">
          Unirse a otro hogar
        </h2>
        <JoinHouseholdForm />
      </section>

      <section aria-labelledby="create-title" className="space-y-3">
        <h2 id="create-title" className="text-lg font-semibold">
          Crear un hogar
        </h2>
        <CreateHouseholdForm />
      </section>

      <section aria-labelledby="session-title" className="space-y-3">
        <h2 id="session-title" className="text-lg font-semibold">
          Sesión
        </h2>
        <LogoutButtons />
      </section>
    </main>
  );
}
