import { useEffect, useState } from 'react';
import type { HealthResponse } from '@sw/shared';
import { t } from './i18n.ts';

type Tab = keyof typeof t.tabs;

function useHealth() {
  const [health, setHealth] = useState<HealthResponse | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    fetch('/api/health')
      .then((r) => (r.ok ? (r.json() as Promise<HealthResponse>) : null))
      .catch(() => null)
      .then((h) => alive && setHealth(h));
    return () => {
      alive = false;
    };
  }, []);
  return health;
}

export function App() {
  const health = useHealth();
  const [tab, setTab] = useState<Tab>('text');

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-stone-200 px-4 text-sm dark:border-stone-800">
        <span className="font-semibold">{t.appName}</span>
        <span className="text-stone-500">
          {t.storyline}: {t.mainline}
        </span>
        <nav className="flex gap-2">
          <button className="rounded px-2 py-1 hover:bg-stone-200 dark:hover:bg-stone-800">🗺 {t.storyMap}</button>
          <button className="rounded px-2 py-1 hover:bg-stone-200 dark:hover:bg-stone-800">👥 {t.characters}</button>
        </nav>
        <span className="ml-auto flex items-center gap-2 text-xs text-stone-500" data-testid="server-status">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              health ? 'bg-emerald-500' : health === null ? 'bg-red-500' : 'bg-stone-400'
            }`}
          />
          {health ? `${t.serverOk} · schema v${health.db.schemaVersion}` : health === null ? t.serverDown : '…'}
        </span>
        <button className="rounded px-2 py-1 hover:bg-stone-200 dark:hover:bg-stone-800">⚙ {t.settings}</button>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-[14rem_minmax(22rem,1fr)_minmax(28rem,1.4fr)]">
        <aside className="flex flex-col border-r border-stone-200 p-3 text-sm dark:border-stone-800">
          <h2 className="mb-2 text-xs font-medium tracking-wide text-stone-500">{t.chapters}</h2>
          <div className="flex-1 text-stone-400">▸ {t.outline}</div>
          <div className="flex flex-col gap-1">
            <button className="rounded border border-dashed border-stone-300 py-1 dark:border-stone-700">+ {t.newChapter}</button>
            <div className="flex gap-1">
              <button className="flex-1 rounded border border-stone-300 py-1 dark:border-stone-700">⇪ {t.import}</button>
              <button className="flex-1 rounded border border-stone-300 py-1 dark:border-stone-700">⇩ {t.export}</button>
            </div>
          </div>
        </aside>

        <section className="flex min-h-0 flex-col border-r border-stone-200 dark:border-stone-800">
          <div className="flex-1 overflow-y-auto p-4 text-sm text-stone-400">{t.chat}</div>
          <div className="border-t border-stone-200 p-3 dark:border-stone-800">
            <textarea
              className="w-full resize-none rounded-lg border border-stone-300 bg-white p-2 text-sm outline-none focus:border-stone-500 dark:border-stone-700 dark:bg-stone-900"
              rows={3}
              placeholder={t.inputPlaceholder}
            />
          </div>
        </section>

        <section className="flex min-h-0 flex-col">
          <div className="flex gap-1 border-b border-stone-200 px-3 pt-2 text-sm dark:border-stone-800">
            {(Object.keys(t.tabs) as Tab[]).map((k) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`rounded-t px-3 py-1.5 ${
                  tab === k ? 'border-b-2 border-stone-800 font-medium dark:border-stone-200' : 'text-stone-500'
                }`}
              >
                {t.tabs[k]}
              </button>
            ))}
          </div>
          <div className="prose-story flex-1 overflow-y-auto p-8 text-stone-400">{t.emptyArtifact}</div>
        </section>
      </main>
    </div>
  );
}
