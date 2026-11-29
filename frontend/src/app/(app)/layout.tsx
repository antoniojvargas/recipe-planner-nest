import Link from 'next/link';

/**
 * Layout común de las vistas autenticadas.
 *
 * Aporta el landmark `main` del que carecían recetas, editor, plan y lista: sin él, los
 * lectores de pantalla no pueden saltar al contenido principal y todo queda fuera de un
 * landmark (reglas `landmark-one-main` y `region` de axe).
 */
export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <header className="flex justify-end border-b border-gray-200 px-4">
        <Link
          href="/settings"
          className="inline-flex min-h-11 items-center text-sm font-medium text-basil-700 underline"
        >
          Hogar y sesión
        </Link>
      </header>
      <main>{children}</main>
    </>
  );
}
