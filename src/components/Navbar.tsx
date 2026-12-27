import { Moon, Plus, Search, Sun } from 'lucide-react';
import type { CatalogStats } from '../types/catalog.ts';
import { BrandLogo } from './BrandLogo.tsx';

export type AppRoute = 'home' | 'plugins' | 'skills' | 'mcp' | 'stacks' | 'convert';

interface NavbarProps {
  activeRoute: AppRoute;
  stats: CatalogStats | null;
  theme: 'dark' | 'light';
  onNavigate: (route: AppRoute) => void;
  onOpenSearch: () => void;
  onToggleTheme: () => void;
  onOpenSubmit: () => void;
}

export function Navbar({
  activeRoute,
  stats,
  theme,
  onNavigate,
  onOpenSearch,
  onToggleTheme,
  onOpenSubmit,
}: NavbarProps) {
  const navItems: { id: AppRoute; label: string; count?: number }[] = [
    { id: 'home', label: 'Overview' },
    { id: 'plugins', label: 'Plugins', count: stats?.pluginsCount },
    { id: 'skills', label: 'Skills', count: stats?.skillsCount },
    { id: 'mcp', label: 'MCP Servers', count: stats?.mcpServersCount },
    { id: 'stacks', label: 'Stacks' },
    { id: 'convert', label: 'Converter' },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md dark:border-zinc-800/80 dark:bg-[#09090d]/90">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* Brand */}
        <a
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('home');
          }}
          className="inline-flex items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950">
            <BrandLogo className="h-[22px] w-[22px]" />
          </span>
          <span className="text-[15.5px] font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Bridgekit
          </span>
        </a>

        {/* Desktop Primary Navigation */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
          {navItems.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <a
                key={item.id}
                href={item.id === 'home' ? '#/' : `#/${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition-colors ${
                  isActive
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100'
                }`}
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' ? (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white dark:bg-zinc-900/15 dark:text-zinc-900'
                        : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                    }`}
                  >
                    {item.count}
                  </span>
                ) : null}
              </a>
            );
          })}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Search all tools"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden rounded border border-zinc-200 bg-white px-1 py-0.5 font-mono text-[10px] leading-none text-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400 lg:inline-block">
              Ctrl K
            </kbd>
          </button>

          <button
            type="button"
            onClick={onOpenSubmit}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Submit a Tool</span>
            <span className="sm:hidden">Submit</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Primary Navigation Bar with subtle right-edge scroll cue */}
      <div className="relative border-t border-zinc-200/70 dark:border-zinc-800/70 md:hidden">
        <nav
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 py-2 pr-10"
          aria-label="Mobile navigation"
        >
          {navItems.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <a
                key={item.id}
                href={item.id === 'home' ? '#/' : `#/${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'bg-zinc-100/80 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                }`}
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' ? (
                  <span className="text-[11px] opacity-75 tabular-nums">
                    {item.count}
                  </span>
                ) : null}
              </a>
            );
          })}
        </nav>
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white via-white/80 to-transparent dark:from-[#09090d] dark:via-[#09090d]/80"
          aria-hidden="true"
        />
      </div>
    </header>
  );
}
