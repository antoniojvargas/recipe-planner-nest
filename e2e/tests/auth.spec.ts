import { randomInt, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'Recetas123!';

/**
 * Cada prueba se presenta con su propia IP para no compartir el límite de login. En la pila
 * E2E no hay Caddy delante, así que Next reenvía a la API el `X-Forwarded-For` recibido.
 */
const randomIp = () => `198.51.${randomInt(1, 255)}.${randomInt(1, 255)}`;
const randomEmail = () => `auth+${randomUUID()}@example.com`;

async function register(page: Page, email: string): Promise<void> {
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Ana');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
}

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

for (const javaScriptEnabled of [true, false]) {
  test.describe(`autenticación ${javaScriptEnabled ? 'con' : 'sin'} JavaScript`, () => {
    test.use({ javaScriptEnabled });

    test('registra la cuenta, rechaza una contraseña errónea y permite entrar', async ({
      page,
      context,
    }) => {
      await context.setExtraHTTPHeaders({ 'x-forwarded-for': randomIp() });
      const email = randomEmail();

      await register(page, email);
      await expect(page).toHaveURL(/\/plan\/\d{4}-\d{2}-\d{2}$/, { timeout: 15_000 });

      await context.clearCookies();
      await page.goto('/login');
      await login(page, email, 'incorrecta');
      // Next añade su propio `role=alert` para anunciar rutas: se filtra por el texto.
      await expect(
        page.getByRole('alert').filter({ hasText: 'Email o contraseña incorrectos' }),
      ).toBeVisible();
      await expect(page.getByLabel('Correo electrónico')).toHaveValue(email);

      await page.getByLabel('Contraseña').fill(PASSWORD);
      await page.getByRole('button', { name: 'Entrar' }).click();
      await expect(page).toHaveURL(/\/plan\/\d{4}-\d{2}-\d{2}$/, { timeout: 15_000 });
    });
  });
}

test('el límite de login se aplica a la IP de cada cliente, no a la de Next', async ({
  page,
  context,
}) => {
  const blocked = page.getByRole('alert').filter({ hasText: 'Demasiadas peticiones' });
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': randomIp() });
  await page.goto('/login');

  // Emails distintos: solo puede saltar el límite por IP, en el sexto intento.
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const response = page.waitForResponse((item) => item.request().method() === 'POST');
    await login(page, randomEmail(), 'incorrecta');
    await response;
  }

  await expect(blocked).toBeVisible();

  await context.setExtraHTTPHeaders({ 'x-forwarded-for': randomIp() });
  await login(page, randomEmail(), 'incorrecta');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Email o contraseña incorrectos' }),
  ).toBeVisible();
});
