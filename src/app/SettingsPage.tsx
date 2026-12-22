import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Chips, Field } from '../components/Chips';
import { db, getSettings, requestPersistentStorage, saveSettings } from '../db';
import { download, exportBackup, importBackup } from '../services/backup';
import type { Mood, Settings } from '../types';
import { MOOD_LABELS, MOODS } from '../types';

export default function SettingsPage() {
  const stored = useLiveQuery(() => getSettings(), []);
  const count = useLiveQuery(() => db.items.count(), []);
  const [s, setS] = useState<Settings>();
  const [msg, setMsg] = useState<string>();
  const [persisted, setPersisted] = useState<boolean>();

  useEffect(() => {
    if (stored && !s) setS(stored);
  }, [stored, s]);
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  if (!s) return null;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS({ ...s, [k]: v });

  const save = async () => {
    await saveSettings({ ...s, workerUrl: s.workerUrl.trim(), appSecret: s.appSecret.trim() });
    // Settings changed: let today's plan be rebuilt and re-asked to the AI.
    await db.plans.clear();
    setMsg('Saved ✓');
  };

  const test = async () => {
    setMsg('Testing…');
    try {
      const res = await fetch(s.workerUrl.trim().replace(/\/$/, '') + '/health', {
        headers: { 'X-App-Secret': s.appSecret.trim() },
        signal: AbortSignal.timeout(10_000),
      });
      const body = await res.json().catch(() => ({}));
      setMsg(res.ok ? `Connected ✓ (model: ${body.model ?? '?'})` : `Failed: HTTP ${res.status}`);
    } catch (e) {
      setMsg(`Failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const onImport = async (file?: File) => {
    if (!file || !confirm('Replace your whole wardrobe with this backup?')) return;
    try {
      const n = await importBackup(file);
      setMsg(`Imported ${n} items ✓`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Settings</h1>

      <section className="space-y-4">
        <h2 className="font-semibold">✨ AI stylist (optional)</h2>
        <p className="text-sm text-gray-500">
          Your Cloudflare Worker URL and shared secret. The Claude API key stays on the Worker and is never stored in this
          app. Without AI, WearWise uses its built-in local engine.
        </p>
        <Field label="Worker URL">
          <input
            className="h-11 w-full rounded-xl border border-gray-300 px-3"
            placeholder="https://wearwise-api.<you>.workers.dev"
            inputMode="url"
            autoCapitalize="off"
            value={s.workerUrl}
            onChange={(e) => set('workerUrl', e.target.value)}
          />
        </Field>
        <Field label="Shared secret">
          <input
            type="password"
            className="h-11 w-full rounded-xl border border-gray-300 px-3"
            autoComplete="off"
            value={s.appSecret}
            onChange={(e) => set('appSecret', e.target.value)}
          />
        </Field>
        <button onClick={() => void test()} className="h-10 rounded-full bg-gray-100 px-4 text-sm">
          Test connection
        </button>
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold">Daily outfits</h2>
        <Field label="Moods on the home page">
          <Chips options={MOODS} value={s.moods} onChange={(v: Mood[]) => v.length && set('moods', MOODS.filter((m) => v.includes(m)))} labels={MOOD_LABELS} />
        </Field>
        <Field label="New outfits every day at">
          <select
            className="h-11 w-full rounded-xl border border-gray-300 bg-white px-3"
            value={s.resetHour}
            onChange={(e) => set('resetHour', Number(e.target.value))}
          >
            {Array.from({ length: 12 }, (_, h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, '0')}:00
              </option>
            ))}
          </select>
        </Field>
        <Field label="Outfits per mood">
          <Chips options={['2', '3', '4', '5'] as const} value={[String(s.outfitsPerMood) as '3']} onChange={([v]) => v && set('outfitsPerMood', Number(v))} single />
        </Field>
      </section>

      <button onClick={() => void save()} className="h-12 w-full rounded-full bg-gray-900 font-semibold text-white">
        Save settings
      </button>
      {msg && <p className="text-center text-sm text-gray-600">{msg}</p>}

      <section className="space-y-3">
        <h2 className="font-semibold">Your data</h2>
        <p className="text-sm text-gray-500">
          {count ?? 0} items, stored only on this phone.{' '}
          {persisted ? 'Storage is persistent ✓' : 'Install the app to your home screen to keep your data safe.'}
        </p>
        {!persisted && (
          <button onClick={() => void requestPersistentStorage().then(setPersisted)} className="h-10 rounded-full bg-gray-100 px-4 text-sm">
            Make storage persistent
          </button>
        )}
        <div className="flex gap-2">
          <button
            onClick={async () => download(await exportBackup(), `wearwise-backup-${new Date().toISOString().slice(0, 10)}.json`)}
            className="h-11 flex-1 rounded-full bg-gray-100 text-sm"
          >
            Export backup
          </button>
          <label className="flex h-11 flex-1 cursor-pointer items-center justify-center rounded-full bg-gray-100 text-sm">
            Import backup
            <input type="file" accept="application/json" className="hidden" onChange={(e) => void onImport(e.target.files?.[0])} />
          </label>
        </div>
      </section>

      <p className="text-center text-xs text-gray-400">WearWise v{__APP_VERSION__}</p>
    </div>
  );
}
