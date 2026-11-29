'use client';

import { useActionState } from 'react';
import { logoutAction, logoutAllAction, type LogoutState } from '@/app/(auth)/actions';

const EMPTY_LOGOUT: LogoutState = { error: null };
const BUTTON_CLASS =
  'min-h-11 w-full rounded-md border border-gray-400 py-2 font-medium text-gray-800 disabled:opacity-60';

export function LogoutButtons() {
  const [single, logout, pending] = useActionState(logoutAction, EMPTY_LOGOUT);
  const [all, logoutAll, pendingAll] = useActionState(logoutAllAction, EMPTY_LOGOUT);
  const error = single.error ?? all.error;

  return (
    <div className="space-y-3">
      {error !== null && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <form action={logout}>
        <button type="submit" disabled={pending} className={BUTTON_CLASS}>
          Cerrar sesión
        </button>
      </form>
      <form action={logoutAll}>
        <button type="submit" disabled={pendingAll} className={BUTTON_CLASS}>
          Cerrar sesión en todos los dispositivos
        </button>
      </form>
    </div>
  );
}
