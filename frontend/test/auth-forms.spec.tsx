// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '@/app/(auth)/login/page';
import RegisterPage from '@/app/(auth)/register/page';

const { loginActionMock, registerActionMock } = vi.hoisted(() => ({
  loginActionMock: vi.fn(),
  registerActionMock: vi.fn(),
}));

vi.mock('@/app/(auth)/actions', () => ({
  loginAction: loginActionMock,
  registerAction: registerActionMock,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('LoginPage', () => {
  it('envía email y contraseña, conserva el email y anuncia el error', async () => {
    loginActionMock.mockResolvedValue({
      values: { email: 'ana@example.com' },
      formError: 'Email o contraseña incorrectos',
      fieldErrors: {},
    });
    render(<LoginPage />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'incorrecta');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Email o contraseña incorrectos');
    const sent = loginActionMock.mock.calls[0]?.[1] as FormData;
    expect(Object.fromEntries(sent)).toEqual({
      email: 'ana@example.com',
      password: 'incorrecta',
    });
    expect(screen.getByLabelText<HTMLInputElement>('Correo electrónico').value).toBe(
      'ana@example.com',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Contraseña').value).toBe('');
  });
});

describe('RegisterPage', () => {
  it('enlaza el error de validación con su campo', async () => {
    registerActionMock.mockResolvedValue({
      values: { email: 'ana@example.com', displayName: 'Ana' },
      formError: null,
      fieldErrors: { email: 'El recurso ya existe' },
    });
    render(<RegisterPage />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Nombre'), 'Ana');
    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'Recetas123!');
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    const error = await screen.findByText('El recurso ya existe');
    const email = screen.getByLabelText('Correo electrónico');

    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-describedby')).toBe(error.id);
    expect(screen.getByLabelText<HTMLInputElement>('Nombre').value).toBe('Ana');
  });
});
