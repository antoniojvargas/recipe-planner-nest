import { randomInt, randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';

const PASSWORD = 'Recetas123!';
const PLAN_URL = /\/plan\/\d{4}-\d{2}-\d{2}$/;

async function newPage(browser: Browser, javaScriptEnabled: boolean): Promise<Page> {
  const context = await browser.newContext({
    javaScriptEnabled,
    // IP propia para no compartir el límite de login entre pruebas.
    extraHTTPHeaders: { 'x-forwarded-for': `198.51.${randomInt(1, 255)}.${randomInt(1, 255)}` },
  });

  return context.newPage();
}

async function register(page: Page, name: string): Promise<string> {
  const email = `hogar+${randomUUID()}@example.com`;

  await page.goto('/register');
  await page.getByLabel('Nombre').fill(name);
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(PLAN_URL, { timeout: 15_000 });

  return email;
}

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Hogar y sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Hogar y sesión' })).toBeVisible();
}

for (const javaScriptEnabled of [true, false]) {
  test(`crear, invitar, unirse y cambiar de hogar ${javaScriptEnabled ? 'con' : 'sin'} JavaScript`, async ({
    browser,
  }) => {
    const ana = await newPage(browser, javaScriptEnabled);
    const bea = await newPage(browser, javaScriptEnabled);
    await register(ana, 'Ana');
    await register(bea, 'Bea');

    await openSettings(ana);
    const createForm = ana.getByRole('form', { name: 'Crear hogar' });
    await createForm.getByLabel('Nombre del hogar').fill('Casa compartida');
    await createForm.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(ana).toHaveURL(PLAN_URL);

    await openSettings(ana);
    await expect(ana.getByRole('heading', { name: 'Miembros de Casa compartida' })).toBeVisible();
    await ana.getByRole('button', { name: 'Generar código de invitación' }).click();
    const code = (await ana.getByTestId('invite-code').innerText()).trim();

    await openSettings(bea);
    await bea.getByLabel('Código de invitación').fill(code);
    await bea.getByRole('button', { name: 'Unirse al hogar' }).click();
    await expect(bea).toHaveURL(PLAN_URL);

    await openSettings(bea);
    await expect(bea.getByRole('heading', { name: 'Miembros de Casa compartida' })).toBeVisible();
    await expect(bea.getByText('Solo quien es propietario puede invitar.')).toBeVisible();

    await bea.getByRole('button', { name: 'Usar Hogar de Bea' }).click();
    await expect(bea.getByRole('heading', { name: 'Miembros de Hogar de Bea' })).toBeVisible();

    // Un código inexistente deja el error en el formulario.
    await bea.getByLabel('Código de invitación').fill('ZZZZ9999');
    await bea.getByRole('button', { name: 'Unirse al hogar' }).click();
    await expect(
      bea.getByRole('alert').filter({ hasText: 'no es válido o ha caducado' }),
    ).toBeVisible();

    await ana.context().close();
    await bea.context().close();
  });
}

test('cerrar sesión borra las cookies; cerrar todas revoca los demás dispositivos', async ({
  browser,
}) => {
  const first = await newPage(browser, true);
  const email = await register(first, 'Ana');

  const second = await newPage(browser, true);
  await second.goto('/login');
  await second.getByLabel('Correo electrónico').fill(email);
  await second.getByLabel('Contraseña').fill(PASSWORD);
  await second.getByRole('button', { name: 'Entrar' }).click();
  await expect(second).toHaveURL(PLAN_URL);

  await openSettings(first);
  await first.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await expect(first).toHaveURL(/\/login$/);
  expect((await first.context().cookies()).map((cookie) => cookie.name)).toEqual([]);
  await first.goto('/settings');
  await expect(first).toHaveURL(/\/login$/);

  // El otro dispositivo sigue dentro y, desde él, se cierran todas las sesiones.
  await first.getByLabel('Correo electrónico').fill(email);
  await first.getByLabel('Contraseña').fill(PASSWORD);
  await first.getByRole('button', { name: 'Entrar' }).click();
  await expect(first).toHaveURL(PLAN_URL);

  const otherRefresh = (await first.context().cookies()).find(
    (cookie) => cookie.name === 'refresh_token',
  );
  const csrf = (await first.context().cookies()).find((cookie) => cookie.name === 'csrf_token');

  await openSettings(second);
  await second.getByRole('button', { name: 'Cerrar sesión en todos los dispositivos' }).click();
  await expect(second).toHaveURL(/\/login$/);

  const replay = await first.context().request.post('/api/auth/refresh', {
    headers: {
      Origin: 'http://localhost:3001',
      'X-CSRF-Token': csrf?.value ?? '',
      Cookie: `csrf_token=${csrf?.value ?? ''}; refresh_token=${otherRefresh?.value ?? ''}`,
    },
  });
  expect(replay.status()).toBe(401);

  await first.context().close();
  await second.context().close();
});
