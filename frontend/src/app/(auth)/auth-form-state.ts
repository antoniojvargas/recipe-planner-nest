import { apiErrorMessage } from '@/lib/api-result';

/** Campos de los formularios de sesión y de hogar. */
export type AuthFieldName = 'email' | 'password' | 'displayName' | 'name' | 'code';

/** Resultado de un envío fallido. La contraseña nunca vuelve al navegador. */
export interface AuthFormState {
  values: Partial<Record<Exclude<AuthFieldName, 'password'>, string>>;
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
