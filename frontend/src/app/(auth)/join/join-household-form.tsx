'use client';

import { useActionState } from 'react';
import { EMPTY_AUTH_FORM_STATE } from '../auth-form-state';
import { AuthInput } from '../auth-input';
import { joinHouseholdAction } from '../household-actions';

export function JoinHouseholdForm() {
  const [state, formAction, pending] = useActionState(joinHouseholdAction, EMPTY_AUTH_FORM_STATE);

  return (
    <form aria-label="Unirse a un hogar" className="space-y-4" action={formAction}>
      {state.formError !== null && (
        <p role="alert" className="text-sm text-red-600">
          {state.formError}
        </p>
      )}

      <AuthInput
        id="invite-code"
        name="code"
        type="text"
        label="Código de invitación"
        autoComplete="one-time-code"
        defaultValue={state.values.code}
        error={state.fieldErrors.code}
      />

      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-full py-2 bg-basil-600 text-white font-medium rounded-md hover:bg-basil-700 transition-colors disabled:opacity-60"
      >
        Unirse al hogar
      </button>
    </form>
  );
}
