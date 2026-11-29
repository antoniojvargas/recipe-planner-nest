'use client';

import { useActionState, useState } from 'react';
import { createInviteAction, type InviteState } from '@/app/(auth)/household-actions';

const EMPTY_INVITE: InviteState = { invite: null, error: null };

export function InviteForm({ timeZone }: Readonly<{ timeZone: string }>) {
  const [state, formAction, pending] = useActionState(createInviteAction, EMPTY_INVITE);
  const [copied, setCopied] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <form action={formAction}>
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 w-full py-2 bg-basil-600 text-white font-medium rounded-md hover:bg-basil-700 transition-colors disabled:opacity-60"
        >
          Generar código de invitación
        </button>
      </form>

      {state.error !== null && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}

      {state.invite !== null && (
        <div className="space-y-2 rounded-md border border-gray-300 p-3">
          <code data-testid="invite-code" className="block font-mono text-lg">
            {state.invite.code}
          </code>
          <p className="text-sm text-gray-600">
            Caduca el{' '}
            {new Intl.DateTimeFormat('es-ES', {
              dateStyle: 'long',
              timeStyle: 'short',
              timeZone,
            }).format(new Date(state.invite.expiresAt))}
            . Generar otro código anula este.
          </p>
          <button
            type="button"
            onClick={() => {
              const { code } = state.invite ?? { code: '' };

              void navigator.clipboard.writeText(code).then(() => {
                setCopied(code);
              });
            }}
            className="min-h-11 w-full rounded-md border border-basil-600 py-2 text-sm font-medium text-basil-700"
          >
            {copied === state.invite.code ? 'Código copiado' : 'Copiar código'}
          </button>
        </div>
      )}
    </div>
  );
}
