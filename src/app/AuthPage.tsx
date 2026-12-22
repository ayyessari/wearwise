import { useState } from 'react';
import { supabase } from '../data/supabase';

type Mode = 'signin' | 'signup' | 'forgot' | 'reset';

const APP_URL = new URL(import.meta.env.BASE_URL, window.location.origin).href;

export default function AuthPage({ recovering, onRecovered }: { recovering?: boolean; onRecovered?: () => void }) {
  const [mode, setMode] = useState<Mode>(recovering ? 'reset' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok?: boolean }>();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(undefined);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: APP_URL } });
        if (error) throw error;
        if (!data.session) setMsg({ ok: true, text: 'Check your inbox and confirm your email, then sign in here.' });
      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: APP_URL });
        if (error) throw error;
        setMsg({ ok: true, text: 'If this email has an account, a reset link is on its way.' });
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        onRecovered?.();
      }
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const titles: Record<Mode, string> = {
    signin: 'Welcome back',
    signup: 'Create your account',
    forgot: 'Reset your password',
    reset: 'Choose a new password',
  };

  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-8 px-6 py-10">
      <div className="space-y-2 text-center">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="mx-auto h-16 w-16" />
        <h1 className="text-3xl font-bold">WearWise</h1>
        <p className="text-gray-500">Your wardrobe, styled every morning.</p>
      </div>

      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <h2 className="text-lg font-semibold">{titles[mode]}</h2>
        {mode !== 'reset' && (
          <input
            type="email"
            required
            autoComplete="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 w-full rounded-xl border border-gray-300 bg-white px-4"
          />
        )}
        {mode !== 'forgot' && (
          <input
            type="password"
            required
            minLength={8}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            placeholder={mode === 'signin' ? 'Password' : 'Password (8+ characters)'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12 w-full rounded-xl border border-gray-300 bg-white px-4"
          />
        )}
        <button disabled={busy} className="h-12 w-full rounded-full bg-gray-900 font-semibold text-white disabled:opacity-50">
          {busy ? '…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Save password'}
        </button>
        {msg && <p className={`text-center text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
      </form>

      {mode !== 'reset' && (
        <div className="space-y-2 text-center text-sm text-gray-600">
          {mode === 'signin' ? (
            <>
              <button onClick={() => setMode('signup')} className="block w-full underline">
                New here? Create an account
              </button>
              <button onClick={() => setMode('forgot')} className="block w-full text-gray-400 underline">
                Forgot password?
              </button>
            </>
          ) : (
            <button onClick={() => setMode('signin')} className="underline">
              Already have an account? Sign in
            </button>
          )}
        </div>
      )}
    </div>
  );
}
