import { useEffect, useState } from 'react';
import AddItemPage from './app/AddItemPage';
import AuthPage from './app/AuthPage';
import SettingsPage from './app/SettingsPage';
import TodayPage from './app/TodayPage';
import WardrobePage from './app/WardrobePage';
import { clearImageCache } from './data/imageCache';
import { isConfigured, useSession } from './data/supabase';

type Tab = 'today' | 'wardrobe' | 'add' | 'settings';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: 'Today', icon: '✨' },
  { id: 'wardrobe', label: 'Wardrobe', icon: '👕' },
  { id: 'add', label: 'Add', icon: '📷' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];

const LAST_USER_KEY = 'wearwise:lastUser';

export default function App() {
  const { session, recovering, clearRecovery } = useSession();
  const [tab, setTab] = useState<Tab>('today');
  const userId = session?.user.id;

  // A different account on this device: drop the previous user's cached photos.
  useEffect(() => {
    if (!userId) return;
    const last = localStorage.getItem(LAST_USER_KEY);
    if (last && last !== userId) void clearImageCache();
    localStorage.setItem(LAST_USER_KEY, userId);
  }, [userId]);

  if (!isConfigured) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-gray-600">
        WearWise is not configured yet: set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (see README).
      </div>
    );
  }
  if (session === undefined) return <div className="flex h-full items-center justify-center text-4xl">👔</div>;
  if (!session || recovering) return <AuthPage recovering={recovering} onRecovered={clearRecovery} />;

  return (
    // key: remount everything when the account changes, so no state leaks between users.
    <div key={userId} className="mx-auto flex h-full max-w-xl flex-col">
      <main className="flex-1 overflow-y-auto px-4 pb-6 pt-[max(env(safe-area-inset-top),1rem)]">
        {tab === 'today' && <TodayPage onAddItems={() => setTab('add')} />}
        {tab === 'wardrobe' && <WardrobePage onAdd={() => setTab('add')} />}
        {tab === 'add' && <AddItemPage />}
        {tab === 'settings' && <SettingsPage email={session.user.email ?? ''} />}
      </main>
      <nav className="grid grid-cols-4 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)]">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${
              tab === t.id ? 'font-semibold text-gray-900' : 'text-gray-400'
            }`}
          >
            <span className="text-xl">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
