import type { Metadata } from 'next';
import { JoinHouseholdForm } from './join-household-form';

export const metadata: Metadata = { title: 'Unirse a un hogar' };

export default function JoinPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="bg-white p-8 rounded-lg shadow-xl max-w-md w-full">
        <h1 className="text-2xl font-bold mb-4">Unirse a un hogar</h1>
        <JoinHouseholdForm />
      </div>
    </main>
  );
}
