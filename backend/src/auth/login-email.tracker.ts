import type { FastifyRequest } from 'fastify';

/**
 * Sujeto del límite de login. Los guards corren antes que el `ValidationPipe`, así que el
 * email llega sin normalizar: se iguala aquí para que cambiar mayúsculas no abra otro cupo.
 * Sin email se cuenta por IP; la validación rechazará la petición después.
 */
export function loginEmailTracker(request: Record<string, unknown>): string {
  const { body, ip } = request as unknown as FastifyRequest;
  const email = (body as { email?: unknown } | null | undefined)?.email;

  return typeof email === 'string' ? `email:${email.trim().toLowerCase()}` : `ip:${ip}`;
}
