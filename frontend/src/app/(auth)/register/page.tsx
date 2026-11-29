'use client';

import { useActionState } from 'react';
import { registerAction } from '../actions';
import { EMPTY_AUTH_FORM_STATE } from '../auth-form-state';
import { AuthInput } from '../auth-input';

export default function RegisterPage() {
  const [state, formAction, pending] = useActionState(registerAction, EMPTY_AUTH_FORM_STATE);

  return (
    <form
      aria-label="Crear cuenta"
      className="bg-white p-8 rounded-lg shadow-xl max-w-md w-full space-y-4"
      action={formAction}
    >
      {state.formError !== null && (
        <p role="alert" className="text-sm text-red-600">
          {state.formError}
        </p>
      )}

      <AuthInput
        id="register-name"
        name="displayName"
        type="text"
        label="Nombre"
        autoComplete="name"
        maxLength={80}
        defaultValue={state.values.displayName}
        error={state.fieldErrors.displayName}
      />
      <AuthInput
        id="register-email"
        name="email"
        type="email"
        label="Correo electrónico"
        autoComplete="email"
        defaultValue={state.values.email}
        error={state.fieldErrors.email}
      />
      <AuthInput
        id="register-password"
        name="password"
        type="password"
        label="Contraseña"
        autoComplete="new-password"
        minLength={8}
        maxLength={128}
        error={state.fieldErrors.password}
      />

      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-full py-2 bg-basil-600 text-white font-medium rounded-md hover:bg-basil-700 transition-colors disabled:opacity-60"
      >
        Crear cuenta
      </button>
    </form>
  );
}
