import { useEffect, useState } from 'react';
import { Chips, Field } from '../components/Chips';
import { clearImageCache } from '../data/imageCache';
import { importLegacyItems, legacyItemCount } from '../data/legacy';
import { useQuery } from '../data/query';
import { deleteAllMyData, deleteAllPlans, getSettings, listItems, saveSettings } from '../data/repo';
import { supabase } from '../data/supabase';
import { aiEnabled } from '../services/ai';
import { download, exportBackup, importBackup } from '../services/backup';
import type { Mood, Settings } from '../types';
import { MOOD_LABELS, MOODS } from '../types';

export default function SettingsPage({ email }: { email: string }) {
  const { data: stored } = useQuery('settings', getSettings);
  const { data: items } = useQuery('items', listItems);
  const [s, setS] = useState<Settings>();
  const [msg, setMsg] = useState<string>();
  const [legacy, setLegacy] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (stored && !s) setS(stored);
  }, [stored, s]);
  useEffect(() => {
    void legacyItemCount().then(setLegacy, () => setLegacy(0));
  }, []);

  const run = async (label: string, fn: () => Promise<string | void>) => {
    setBusy(true);
    setMsg(label);
    try {
      setMsg((await fn()) || 'Done ✓');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    await clearImageCache();
    window.location.reload();
  };

  if (!s) return null;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS({ ...s, [k]: v });

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Settings</h1>

      <section className="space-y-3">
        <h2 className="font-semibold">Account</h2>
        <p className="text-sm text-gray-600">
          Signed in as <span className="font-medium">{email}</span>. Your wardrobe ({items?.length ?? 0} items) is saved to
          your account. Only you can see it, from any device.
        </p>
        <button onClick={() => void signOut()} className="h-10 rounded-full bg-gray-100 px-4 text-sm">
          Sign out
        </button>
      </section>

      {legacy > 0 && (
        <section className="space-y-3 rounded-2xl bg-amber-50 p-4">
          <h2 className="font-semibold">Items saved on this phone</h2>
          <p className="text-sm text-gray-700">
            {legacy} item{legacy > 1 ? 's were' : ' was'} added before accounts existed. Upload {legacy > 1 ? 'them' : 'it'} to
            your account?
          </p>
          <button
            disabled={busy}
            onClick={() =>
              void run('Uploading…', async () => {
                const n = await importLegacyItems((d, t) => setMsg(`Uploading ${d}/${t}…`));
                setLegacy(0);
                return `Uploaded ${n} items ✓`;
              })
            }
            className="h-10 rounded-full bg-gray-900 px-4 text-sm text-white disabled:opacity-50"
          >
            Upload to my account
          </button>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="font-semibold">Daily outfits</h2>
        <p className="text-sm text-gray-500">{aiEnabled() ? '✨ AI stylist is on.' : 'AI stylist is not configured: using local picks.'}</p>
        <Field label="Moods on the home page">
          <Chips
            options={MOODS}
            value={s.moods}
            onChange={(v: Mood[]) => v.length && set('moods', MOODS.filter((m) => v.includes(m)))}
            labels={MOOD_LABELS}
          />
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
          <Chips
            options={['2', '3', '4', '5'] as const}
            value={[String(s.outfitsPerMood) as '3']}
            onChange={([v]) => v && set('outfitsPerMood', Number(v))}
            single
          />
        </Field>
        <button
          disabled={busy}
          onClick={() =>
            void run('Saving…', async () => {
              await saveSettings(s);
              await deleteAllPlans(); // today's outfits are rebuilt with the new settings
              return 'Saved ✓';
            })
          }
          className="h-12 w-full rounded-full bg-gray-900 font-semibold text-white disabled:opacity-50"
        >
          Save settings
        </button>
      </section>

      {msg && <p className="text-center text-sm text-gray-600">{msg}</p>}

      <section className="space-y-3">
        <h2 className="font-semibold">Your data</h2>
        <div className="flex gap-2">
          <button
            disabled={busy}
            onClick={() =>
              void run('Preparing backup…', async () => {
                download(await exportBackup(), `wearwise-backup-${new Date().toISOString().slice(0, 10)}.json`);
                return 'Backup downloaded ✓';
              })
            }
            className="h-11 flex-1 rounded-full bg-gray-100 text-sm"
          >
            Export backup
          </button>
          <label className="flex h-11 flex-1 cursor-pointer items-center justify-center rounded-full bg-gray-100 text-sm">
            Import backup
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void run('Importing…', async () => `Imported ${await importBackup(f, (d, t) => setMsg(`Importing ${d}/${t}…`))} items ✓`);
              }}
            />
          </label>
        </div>
        <button
          disabled={busy}
          onClick={() => {
            if (confirm('Delete your whole wardrobe, photos and history from your account? This cannot be undone.'))
              void run('Deleting…', async () => {
                await deleteAllMyData();
                await clearImageCache();
                return 'All your data was deleted.';
              });
          }}
          className="h-11 w-full rounded-full border border-red-300 text-sm text-red-600"
        >
          Delete all my data
        </button>
      </section>

      <p className="text-center text-xs text-gray-400">WearWise v{__APP_VERSION__}</p>
    </div>
  );
}
