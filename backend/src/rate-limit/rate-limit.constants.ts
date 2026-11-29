/** Throttler que cuenta por IP del cliente. */
export const IP_THROTTLER = 'ip';
/** Throttler que cuenta por el sujeto de la ruta: el email en login, la familia en refresh. */
export const SUBJECT_THROTTLER = 'subject';

/** 5 intentos por minuto, tanto por IP como por email. `ttl` en milisegundos. */
export const LOGIN_RATE_LIMIT = { limit: 5, ttl: 60_000 };

/** 30 rotaciones por hora y familia de refresh. */
export const REFRESH_RATE_LIMIT = { limit: 30, ttl: 3_600_000 };

export const RATE_LIMITED_MESSAGE = 'Demasiadas peticiones. Inténtalo de nuevo más tarde';
