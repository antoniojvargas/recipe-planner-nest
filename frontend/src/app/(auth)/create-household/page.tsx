import type { Metadata } from 'next';
import { CreateHouseholdForm } from './create-household-form';

export const metadata: Metadata = { title: 'Nuevo hogar' };

export default function CreateHouseholdPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="bg-white p-8 rounded-lg shadow-xl max-w-md w-full">
        <h1 className="text-2xl font-bold mb-4">Nuevo hogar</h1>
        <CreateHouseholdForm />
      </div>
    </main>
  );
}
