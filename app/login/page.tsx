"use client";
import { useEffect, useState, type FormEvent } from 'react';
export default function SignInPage() {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [setup, setSetup] = useState(false);
  useEffect(() => {
    fetch('/api/auth/register').then(r => r.json()).then(data => {
      setSetup(data.setupRequired === true);
      if (data.setupRequired) setRegister(true);
    }).catch(() => setError('Le serveur est indisponible. Réessayez.'));
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setBusy(true);
    const form = new FormData(event.currentTarget);
    const body = { email: form.get('email'), password: form.get('password'), name: form.get('name') };
    try {
      if (register) {
        const created = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!created.ok) throw new Error((await created.json()).error);
      }
      const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error((await response.json()).error);
      window.location.assign('/');
    } catch (e) { setError(e instanceof Error ? e.message : 'Connexion impossible.'); }
    finally { setBusy(false); }
  }
  return <main className="min-h-screen bg-[#F7F9FC] flex items-center justify-center px-4 py-12">
    <section className="w-full max-w-md bg-[#FFFFFF] rounded-lg border border-[#E2E8F0] p-6 sm:p-8 text-[#1A2332]">
      <a href="/login" className="text-2xl font-bold tracking-tight text-[#102A43]">Axly</a>
      <h1 className="text-2xl font-semibold tracking-tight mt-8 mb-2">{register ? 'Créer un compte' : 'Se connecter'}</h1>
      <p className="text-sm text-[#5A6B7D] mb-6">Retrouvez les prompts et les créations de votre équipe.</p>
      <form onSubmit={submit} className="space-y-4">
        {register && <label className="block text-sm">Nom<input name="name" required minLength={2} maxLength={80} autoComplete="name" className="mt-1 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 focus:outline-[#E8663D]" /></label>}
        <label className="block text-sm">E-mail<input name="email" type="email" required maxLength={254} autoComplete="username" className="mt-1 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 focus:outline-[#E8663D]" /></label>
        <label className="block text-sm">Mot de passe<input name="password" type="password" required minLength={register ? 12 : 1} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} className="mt-1 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 focus:outline-[#E8663D]" /></label>
        {register && <p className="text-xs text-[#5A6B7D]">12 caractères minimum. {setup ? 'Créez le premier compte administrateur.' : 'Votre compte aura le rôle Contributeur.'}</p>}
        {error && <p role="alert" className="text-sm text-[#DC2626]">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-[#E8663D] px-4 py-2 text-[#FFFFFF] font-medium cursor-pointer hover:bg-[#D4552E] focus-visible:outline focus-visible:outline-offset-2 disabled:opacity-60">{busy ? 'Veuillez patienter…' : register ? 'Créer mon compte' : 'Se connecter'}</button>
      </form>
      <button type="button" onClick={() => { setRegister(!register); setError(''); }} className="mt-5 text-sm text-[#102A43] underline cursor-pointer focus-visible:outline focus-visible:outline-offset-2">{register ? 'Déjà un compte ? Se connecter' : 'Créer un compte'}</button>
    </section>
  </main>;
}
