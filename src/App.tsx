import { AlertCircle, Check } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer.tsx';
import { GlobalSearchModal } from './components/GlobalSearchModal.tsx';
import { type AppRoute, Navbar } from './components/Navbar.tsx';
import { PluginDetailModal } from './components/PluginDetailModal.tsx';
import { SubmitModal } from './components/SubmitModal.tsx';
import { CatalogPage } from './pages/CatalogPage.tsx';
import { ConverterPage } from './pages/ConverterPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { StacksPage } from './pages/StacksPage.tsx';
import type { AgentTarget, CatalogFile, CatalogPlugin, PluginCategory } from './types/catalog.ts';

interface ParsedHashRoute {
  route: AppRoute;
  category: PluginCategory | 'all';
  toolId: string | null;
}

const VALID_CATEGORIES = new Set<string>([
  'Developer Tools',
  'Databases & Data',
  'Cloud & DevOps',
  'Design & Frontend',
  'Productivity & Docs',
  'Testing & QA',
  'Security & Compliance',
  'AI & Research',
]);

const VALID_AGENTS = new Set<AgentTarget>(['antigravity', 'cursor', 'claude', 'codex']);

function parseHashRoute(): ParsedHashRoute {
  const raw = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '/';
  const [pathPart, queryPart] = raw.split('?');
  const segments = (pathPart ?? '/')
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean);

  const first = (segments[0] ?? '').toLowerCase();
  const second = segments[1] ? decodeURIComponent(segments[1]) : null;

  let route: AppRoute = 'home';
  let toolId: string | null = null;

  if (first === 'plugins') {
    route = 'plugins';
    toolId = second;
  } else if (first === 'skills') {
    route = 'skills';
    toolId = second;
  } else if (first === 'mcp' || first === 'mcp-servers') {
    route = 'mcp';
    toolId = second;
  } else if (first === 'stacks') {
    route = 'stacks';
  } else if (first === 'convert' || first === 'converter') {
    route = 'convert';
  } else if (first === 'tool' && second) {
    route = 'home';
    toolId = second;
  }

  let category: PluginCategory | 'all' = 'all';
  if (queryPart) {
    const params = new URLSearchParams(queryPart);
    const cat = params.get('category');
    if (cat && VALID_CATEGORIES.has(cat)) {
      category = cat as PluginCategory;
    }
  }

  return { route, category, toolId };
}

function buildHashUrl(route: AppRoute, category?: PluginCategory, toolId?: string | null): string {
  if (toolId) {
    const prefix = route === 'home' ? '#/tool' : `#/${route}`;
    return `${prefix}/${encodeURIComponent(toolId)}`;
  }
  const base = route === 'home' ? '#/' : `#/${route}`;
  if (route !== 'home' && category) {
    return `${base}?category=${encodeURIComponent(category)}`;
  }
  return base;
}

const CATALOG_CACHE_KEY = 'bridgekit-catalog-cache-v1';

function readCachedCatalog(): CatalogFile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CatalogFile;
    if (parsed && Array.isArray(parsed.plugins)) return parsed;
  } catch {
    // Ignore storage errors
  }
  return null;
}

export default function App() {
  const [catalog, setCatalog] = useState<CatalogFile | null>(() => readCachedCatalog());
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    const stored = window.localStorage.getItem('bridgekit-theme');
    if (stored === 'light' || stored === 'dark') return stored;
    return 'dark';
  });
  const [preferredAgent, setPreferredAgent] = useState<AgentTarget>(() => {
    if (typeof window === 'undefined') return 'antigravity';
    const stored = window.localStorage.getItem('bridgekit-agent') as AgentTarget | null;
    if (stored && VALID_AGENTS.has(stored)) return stored;
    return 'antigravity';
  });

  const [routeState, setRouteState] = useState<ParsedHashRoute>(() => parseHashRoute());
  const [selectedPlugin, setSelectedPlugin] = useState<CatalogPlugin | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Sync theme to document root
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('bridgekit-theme', theme);
  }, [theme]);

  // Persist preferred coding agent
  const handleSelectPreferredAgent = useCallback((agent: AgentTarget) => {
    setPreferredAgent(agent);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('bridgekit-agent', agent);
    }
  }, []);

  // Global Cmd+K / Ctrl+K shortcut for cross-catalog search
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Listen for browser back/forward hash navigation
  useEffect(() => {
    const handleHashChange = () => {
      const parsed = parseHashRoute();
      setRouteState(parsed);
      if (!parsed.toolId) {
        setSelectedPlugin(null);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Delay loading skeleton by 200ms so fast loads never flash placeholder boxes
  useEffect(() => {
    if (catalog) {
      setShowSkeleton(false);
      return;
    }
    const timer = window.setTimeout(() => setShowSkeleton(true), 200);
    return () => window.clearTimeout(timer);
  }, [catalog]);

  // Load static catalog.json (refreshes cache silently in the background)
  useEffect(() => {
    const controller = new AbortController();
    fetch('./catalog.json', { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} loading catalog.json`);
        return res.json() as Promise<CatalogFile>;
      })
      .then((data) => {
        setCatalog(data);
        setLoadError(null);
        try {
          window.sessionStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(data));
        } catch {
          // Ignore quota errors
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'Failed to load catalog.json';
        setLoadError(msg);
      });
    return () => controller.abort();
  }, []);

  // Sync deep-linked toolId in hash to modal state once catalog loads
  useEffect(() => {
    if (!catalog) return;
    if (routeState.toolId) {
      const found = catalog.plugins.find((p) => p.id === routeState.toolId);
      setSelectedPlugin(found ?? null);
    } else {
      setSelectedPlugin(null);
    }
  }, [catalog, routeState.toolId]);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const navigate = useCallback((route: AppRoute, params?: { category?: PluginCategory }) => {
    const nextHash = buildHashUrl(route, params?.category, null);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setRouteState({ route, category: params?.category ?? 'all', toolId: null });
    setSelectedPlugin(null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleInspect = useCallback(
    (plugin: CatalogPlugin) => {
      setSelectedPlugin(plugin);
      const nextHash = buildHashUrl(routeState.route, undefined, plugin.id);
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
      setRouteState((prev) => ({ ...prev, toolId: plugin.id }));
    },
    [routeState.route],
  );

  const handleCloseModal = useCallback(() => {
    setSelectedPlugin(null);
    const nextHash = buildHashUrl(
      routeState.route,
      routeState.category === 'all' ? undefined : routeState.category,
      null,
    );
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
    setRouteState((prev) => ({ ...prev, toolId: null }));
  }, [routeState.route, routeState.category]);

  return (
    <div className="flex min-h-screen flex-col bg-white text-zinc-900 antialiased selection:bg-indigo-500/20 dark:bg-[#09090d] dark:text-zinc-100">
      <Navbar
        activeRoute={routeState.route}
        stats={catalog?.stats ?? null}
        theme={theme}
        onNavigate={(r) => navigate(r)}
        onOpenSearch={() => setSearchOpen(true)}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onOpenSubmit={() => setSubmitModalOpen(true)}
      />

      <main className="flex-1">
        {loadError ? (
          <div className="mx-auto max-w-2xl px-4 py-20 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Could not load catalog.json
            </h1>
            <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">{loadError}</p>
          </div>
        ) : !catalog ? (
          showSkeleton ? (
            <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-64 animate-pulse rounded-2xl border border-zinc-200 bg-zinc-100/70 dark:border-zinc-800 dark:bg-zinc-900/50"
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="min-h-[calc(100dvh-61px)]" />
          )
        ) : routeState.route === 'home' ? (
          <HomePage
            catalog={catalog}
            onNavigate={navigate}
            onInspect={handleInspect}
            onOpenSearch={() => setSearchOpen(true)}
            onNotify={notify}
          />
        ) : routeState.route === 'stacks' ? (
          <StacksPage
            allEntries={catalog.plugins}
            preferredAgent={preferredAgent}
            onSelectPreferredAgent={handleSelectPreferredAgent}
            onInspect={handleInspect}
            onNotify={notify}
          />
        ) : routeState.route === 'convert' ? (
          <ConverterPage
            preferredAgent={preferredAgent}
            onSelectPreferredAgent={handleSelectPreferredAgent}
            onNotify={notify}
          />
        ) : (
          <CatalogPage
            kind={
              routeState.route === 'plugins'
                ? 'plugin'
                : routeState.route === 'skills'
                  ? 'skill'
                  : 'mcp-server'
            }
            allEntries={catalog.plugins}
            initialCategory={routeState.category}
            preferredAgent={preferredAgent}
            onSelectPreferredAgent={handleSelectPreferredAgent}
            onInspect={handleInspect}
            onNotify={notify}
          />
        )}
      </main>

      <Footer
        generatedAt={catalog?.generatedAt}
        totalEntries={catalog?.totalPlugins ?? 0}
        onNavigate={(r) => navigate(r)}
        onOpenSubmit={() => setSubmitModalOpen(true)}
        onNotify={notify}
      />

      <GlobalSearchModal
        open={searchOpen}
        entries={catalog?.plugins ?? []}
        onClose={() => setSearchOpen(false)}
        onSelect={handleInspect}
      />

      <PluginDetailModal
        plugin={selectedPlugin}
        preferredAgent={preferredAgent}
        onSelectPreferredAgent={handleSelectPreferredAgent}
        onClose={handleCloseModal}
        onNotify={notify}
      />

      <SubmitModal
        open={submitModalOpen}
        onClose={() => setSubmitModalOpen(false)}
        onNotify={notify}
      />

      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs font-medium text-zinc-100 shadow-xl dark:border-zinc-700 dark:bg-zinc-100 dark:text-zinc-950"
        >
          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400 dark:text-emerald-600" aria-hidden="true" />
          <span className="truncate">{toast}</span>
        </div>
      ) : null}
    </div>
  );
}
