"use client";
import { useEffect, useState } from 'react';
type Account = { id: string; email: string; name: string; role: string };
export default function AccountsPage() {
  const [users, setUsers] = useState<Account[]>([]);
  const [currentId, setCurrentId] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    fetch('/api/accounts').then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setUsers(data.users); setCurrentId(data.currentUserId);
    }).catch(e => setMessage(e.message));
  }, []);
  async function changeRole(id: string, role: string) {
    setBusy(id); setMessage('');
    try {
      const response = await fetch('/api/accounts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, role }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setUsers(previous => previous.map(user => user.id === id ? { ...user, role } : user));
      setMessage('Rôle mis à jour.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Modification impossible.'); }
    finally { setBusy(''); }
  }
  return <main className="min-h-screen bg-[#F7F9FC] px-4 py-8 text-[#102A43]"><section className="mx-auto max-w-3xl">
    <a href="/settings" className="underline focus-visible:outline">Retour aux paramètres</a>
    <h1 className="mt-6 text-2xl font-semibold tracking-tight">Comptes et rôles</h1>
    <p className="mt-2 text-sm text-[#5A6B7D]">Les nouveaux comptes sont contributeurs. Votre propre rôle est protégé.</p>
    <p role="status" className="my-4 text-sm">{message}</p>
    <div className="space-y-3">{users.map(user => <div key={user.id} className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><p className="font-semibold">{user.name}</p><p className="break-all text-sm text-[#5A6B7D]">{user.email}</p></div>
      <select aria-label={'Rôle de ' + user.name} value={user.role} disabled={user.id === currentId || busy !== ''} onChange={event => changeRole(user.id, event.target.value)} className="h-10 rounded-md border border-[#E2E8F0] px-3 text-sm focus-visible:outline disabled:opacity-60">
        {['Contributeur', 'Modérateur', 'Administrateur'].map(role => <option key={role}>{role}</option>)}
      </select>
    </div>)}</div>
  </section></main>;
}
