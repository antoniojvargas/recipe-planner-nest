'use client';

import { useActionState } from 'react';
import { EMPTY_AUTH_FORM_STATE } from '../auth-form-state';
import { AuthInput } from '../auth-input';
import { createHouseholdAction } from '../household-actions';

export function CreateHouseholdForm() {
  const [state, formAction, pending] = useActionState(createHouseholdAction, EMPTY_AUTH_FORM_STATE);

  return (
    <form aria-label="Crear hogar" className="space-y-4" action={formAction}>
      {state.formError !== null && (
        <p role="alert" className="text-sm text-red-600">
          {state.formError}
        </p>
      )}

      <AuthInput
        id="household-name"
        name="name"
        type="text"
        label="Nombre del hogar"
        autoComplete="off"
        maxLength={80}
        defaultValue={state.values.name}
        error={state.fieldErrors.name}
      />

      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-full py-2 bg-basil-600 text-white font-medium rounded-md hover:bg-basil-700 transition-colors disabled:opacity-60"
      >
        Crear hogar
      </button>
    </form>
  );
}
