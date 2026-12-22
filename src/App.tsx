import { useState } from 'react';
import AddItemPage from './app/AddItemPage';
import SettingsPage from './app/SettingsPage';
import TodayPage from './app/TodayPage';
import WardrobePage from './app/WardrobePage';

type Tab = 'today' | 'wardrobe' | 'add' | 'settings';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: 'Today', icon: '✨' },
  { id: 'wardrobe', label: 'Wardrobe', icon: '👕' },
  { id: 'add', label: 'Add', icon: '📷' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('today');
  return (
    <div className="mx-auto flex h-full max-w-xl flex-col">
      <main className="flex-1 overflow-y-auto px-4 pb-6 pt-[max(env(safe-area-inset-top),1rem)]">
        {tab === 'today' && <TodayPage onAddItems={() => setTab('add')} />}
        {tab === 'wardrobe' && <WardrobePage onAdd={() => setTab('add')} />}
        {tab === 'add' && <AddItemPage />}
        {tab === 'settings' && <SettingsPage />}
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
