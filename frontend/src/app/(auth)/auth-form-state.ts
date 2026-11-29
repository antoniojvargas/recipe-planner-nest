import { apiErrorMessage } from '@/lib/api-result';

export type AuthFieldName = 'email' | 'password' | 'displayName';

/** Resultado de un envío fallido. La contraseña nunca vuelve al navegador. */
export interface AuthFormState {
  values: { email?: string; displayName?: string };
  /** Error que no pertenece a ningún campo: credenciales, límite de peticiones, etc. */
  formError: string | null;
  fieldErrors: Partial<Record<AuthFieldName, string>>;
}

export const EMPTY_AUTH_FORM_STATE: AuthFormState = {
  values: {},
  formError: null,
  fieldErrors: {},
};

interface ApiErrorBody {
  error?: { details?: { field: AuthFieldName; message: string }[] };
}

/** Traduce el sobre de error de la API al estado del formulario. */
export function failedAuthState(
  body: unknown,
  fallback: string,
  values: AuthFormState['values'],
): AuthFormState {
  const details = (body as ApiErrorBody | null | undefined)?.error?.details ?? [];

  return {
    values,
    formError: details.length > 0 ? null : apiErrorMessage(body, fallback),
    fieldErrors: Object.fromEntries(details.map(({ field, message }) => [field, message])),
  };
}
