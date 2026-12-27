import Fuse from 'fuse.js';
import {
  Blocks,
  BookOpen,
  ChevronDown,
  Cpu,
  FolderKanban,
  Info,
  LayoutGrid,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CatalogRow } from '../components/CatalogRow.tsx';
import { PluginCard } from '../components/PluginCard.tsx';
import type {
  AgentTarget,
  CatalogPlugin,
  EntryKind,
  McpTransport,
  OverallStatus,
  PluginCategory,
} from '../types/catalog.ts';

type AgentFilter = 'all' | 'antigravity' | 'cursor' | 'codex';
type StatusFilter = 'all' | OverallStatus;
type TransportFilter = 'all' | McpTransport;
type SortMode = 'stars' | 'ready' | 'name' | 'recent';
type ViewMode = 'grid' | 'grouped';

interface CatalogPageProps {
  kind: EntryKind;
  allEntries: CatalogPlugin[];
  initialCategory?: PluginCategory | 'all';
  preferredAgent: AgentTarget;
  onSelectPreferredAgent: (agent: AgentTarget) => void;
  onInspect: (plugin: CatalogPlugin) => void;
  onNotify: (message: string) => void;
}

const KIND_META: Record<
  EntryKind,
  {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    icon: typeof Blocks;
    accentText: string;
    installGuide: { agent: string; path: string }[];
  }
> = {
  plugin: {
    title: 'Plugins',
    subtitle:
      'Complete tool bundles for code review, language support (autocomplete and diagnostics), automation scripts, and workflows. Searchable and ready to install in any coding agent.',
    searchPlaceholder: 'Search plugins by name, language, code review, security, or repository...',
    icon: Blocks,
    accentText: 'text-indigo-600 dark:text-indigo-400',
    installGuide: [
      { agent: 'Antigravity', path: 'agy plugin install <repo-url>  (or agy plugin import claude)' },
      { agent: 'Cursor', path: '1-click Cursor link + copy skills/* into .cursor/rules/' },
      { agent: 'Claude Code', path: 'claude plugin install <name>@<marketplace>' },
      { agent: 'OpenAI Codex', path: 'codex mcp add ... + copy skills/* into ~/.codex/skills/' },
    ],
  },
  skill: {
    title: 'Skills (Instruction Guides)',
    subtitle:
      'Reusable step-by-step instruction files (SKILL.md) that teach your coding agent best practices for design, documents, testing, databases, and security.',
    searchPlaceholder: 'Search skills by topic, framework, PDF, testing, React, or security...',
    icon: BookOpen,
    accentText: 'text-violet-600 dark:text-violet-400',
    installGuide: [
      { agent: 'Antigravity', path: '~/.gemini/config/skills/<name>/SKILL.md  (or .agents/skills/)' },
      { agent: 'Cursor', path: '.cursor/rules/<name>.mdc  (workspace rules folder)' },
      { agent: 'Claude Code', path: '~/.claude/skills/<name>/SKILL.md' },
      { agent: 'OpenAI Codex', path: '~/.codex/skills/<name>/SKILL.md' },
    ],
  },
  'mcp-server': {
    title: 'MCP Servers (External Tools)',
    subtitle:
      'Model Context Protocol (MCP) servers that connect your coding agent directly to databases, web browsers, documentation, and cloud tools, with ready-to-paste configs.',
    searchPlaceholder: 'Search MCP servers by database, cloud, browser, search, or tool name...',
    icon: Cpu,
    accentText: 'text-sky-600 dark:text-sky-400',
    installGuide: [
      { agent: 'Antigravity', path: '~/.gemini/config/mcp_config.json  (older SSE servers use a small bridge)' },
      { agent: 'Cursor', path: '1-click Cursor link or .cursor/mcp.json' },
      { agent: 'Claude Code', path: 'claude mcp add <name> -- <command>' },
      { agent: 'OpenAI Codex', path: 'codex mcp add <name> -- <cmd>  or ~/.codex/config.toml' },
    ],
  },
};

const STATUS_PRIORITY: Record<OverallStatus, number> = {
  ready: 0,
  partial: 1,
  'sse-cursor-only': 2,
  'native-exists': 3,
  'upstream-only': 4,
};

export function CatalogPage({
  kind,
  allEntries,
  initialCategory = 'all',
  preferredAgent,
  onSelectPreferredAgent,
  onInspect,
  onNotify,
}: CatalogPageProps) {
  const [query, setQuery] = useState('');
  const [agentFilter, setAgentFilter] = useState<AgentFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<PluginCategory | 'all'>(initialCategory);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [transportFilter, setTransportFilter] = useState<TransportFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('stars');
  const [viewMode, setViewMode] = useState<ViewMode>('grouped');
  const [showGuide, setShowGuide] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(18);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Sync filters when switching route or incoming category param
  useEffect(() => {
    setQuery('');
    setAgentFilter('all');
    setStatusFilter('all');
    setTransportFilter('all');
    setCategoryFilter(initialCategory);
    setVisibleLimit(18);
  }, [kind, initialCategory]);

  // Fixed '/' search shortcut (capture phase + preventDefault + rAF focus so '/' never leaks into input)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      window.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  const kindEntries = useMemo(
    () => allEntries.filter((entry) => entry.kind === kind),
    [allEntries, kind],
  );

  const kindStats = useMemo(() => {
    const usableAntigravity = kindEntries.filter(
      (e) =>
        e.compatibility.antigravityStatus === 'ready' ||
        e.compatibility.antigravityStatus === 'partial',
    ).length;
    const usableCursor = kindEntries.filter(
      (e) =>
        e.compatibility.cursorStatus === 'ready' || e.compatibility.cursorStatus === 'partial',
    ).length;
    const usableCodex = kindEntries.filter(
      (e) =>
        e.compatibility.codexStatus === 'ready' || e.compatibility.codexStatus === 'partial',
    ).length;
    const readyCount = kindEntries.filter((e) => e.compatibility.overallStatus === 'ready').length;
    return {
      total: kindEntries.length,
      usableAntigravity,
      usableCursor,
      usableCodex,
      readyCount,
    };
  }, [kindEntries]);

  const categoriesWithCounts = useMemo(() => {
    const counts = new Map<PluginCategory, number>();
    for (const entry of kindEntries) {
      counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [kindEntries]);

  const fuse = useMemo(
    () =>
      new Fuse(kindEntries, {
        keys: [
          { name: 'displayName', weight: 0.35 },
          { name: 'name', weight: 0.25 },
          { name: 'description', weight: 0.2 },
          { name: 'tags', weight: 0.1 },
          { name: 'category', weight: 0.05 },
          { name: 'sourceRepo', weight: 0.05 },
        ],
        threshold: 0.34,
        ignoreLocation: true,
      }),
    [kindEntries],
  );

  const filteredEntries = useMemo(() => {
    const searched = query.trim().length > 0 ? fuse.search(query.trim()).map((r) => r.item) : kindEntries;

    const matching = searched.filter((entry) => {
      if (
        agentFilter === 'antigravity' &&
        entry.compatibility.antigravityStatus !== 'ready' &&
        entry.compatibility.antigravityStatus !== 'partial'
      ) {
        return false;
      }
      if (
        agentFilter === 'cursor' &&
        entry.compatibility.cursorStatus !== 'ready' &&
        entry.compatibility.cursorStatus !== 'partial'
      ) {
        return false;
      }
      if (
        agentFilter === 'codex' &&
        entry.compatibility.codexStatus !== 'ready' &&
        entry.compatibility.codexStatus !== 'partial'
      ) {
        return false;
      }
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'all' && entry.compatibility.overallStatus !== statusFilter) {
        return false;
      }
      if (
        kind === 'mcp-server' &&
        transportFilter !== 'all' &&
        !entry.components.mcpTransports.includes(transportFilter)
      ) {
        return false;
      }
      return true;
    });

    if (query.trim().length > 0) {
      return matching;
    }

    return [...matching].sort((a, b) => {
      if (sortMode === 'stars') {
        if (b.stars !== a.stars) return b.stars - a.stars;
        return a.displayName.localeCompare(b.displayName);
      }
      if (sortMode === 'ready') {
        const diff =
          STATUS_PRIORITY[a.compatibility.overallStatus] -
          STATUS_PRIORITY[b.compatibility.overallStatus];
        if (diff !== 0) return diff;
        return b.stars - a.stars;
      }
      if (sortMode === 'recent') {
        return b.lastChecked.localeCompare(a.lastChecked);
      }
      return a.displayName.localeCompare(b.displayName);
    });
  }, [
    query,
    fuse,
    kindEntries,
    agentFilter,
    categoryFilter,
    statusFilter,
    kind,
    transportFilter,
    sortMode,
  ]);

  const groupedEntries = useMemo(() => {
    const groups = new Map<PluginCategory, CatalogPlugin[]>();
    for (const entry of filteredEntries) {
      const existing = groups.get(entry.category) ?? [];
      existing.push(entry);
      groups.set(entry.category, existing);
    }
    return Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filteredEntries]);

  const defaultAgentTab: AgentTarget =
    agentFilter === 'cursor'
      ? 'cursor'
      : agentFilter === 'codex'
        ? 'codex'
        : agentFilter === 'antigravity'
          ? 'antigravity'
          : preferredAgent;
  const meta = KIND_META[kind];
  const HeaderIcon = meta.icon;

  const hasActiveFilters =
    query.trim().length > 0 ||
    agentFilter !== 'all' ||
    categoryFilter !== 'all' ||
    statusFilter !== 'all' ||
    transportFilter !== 'all';

  function resetFilters() {
    setQuery('');
    setAgentFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
    setTransportFilter('all');
  }

  const displayedGridEntries = filteredEntries.slice(0, visibleLimit);

  return (
    <div className="min-h-[calc(100dvh-120px)]">
      {/* ==================== PAGE HEADER BAND ==================== */}
      <section className="border-b border-zinc-200/80 bg-zinc-50/70 py-8 dark:border-zinc-800/80 dark:bg-[#0d0d12] sm:py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl space-y-2.5">
              <div className="flex items-center gap-2">
                <HeaderIcon className={`h-5 w-5 ${meta.accentText}`} aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Bridgekit Directory
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-4xl">
                {meta.title}
              </h1>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                {meta.subtitle}
              </p>
            </div>

            {/* Compact factual summary */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900/70">
                <p className="text-lg font-bold leading-none text-zinc-950 tabular-nums dark:text-zinc-50">
                  {kindStats.total}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">Indexed</p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900/70">
                <p className="text-lg font-bold leading-none text-emerald-600 tabular-nums dark:text-emerald-400">
                  {kindStats.readyCount}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">Ready now</p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900/70">
                <p className="text-lg font-bold leading-none text-zinc-950 tabular-nums dark:text-zinc-50">
                  {categoriesWithCounts.length}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Categories
                </p>
              </div>
            </div>
          </div>

          {/* Expandable Agent Install Paths Cheat Sheet */}
          <div className="mt-5">
            <button
              type="button"
              onClick={() => setShowGuide((prev) => !prev)}
              aria-expanded={showGuide}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Info className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
              <span>Where {meta.title.toLowerCase()} install across coding agents</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showGuide ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {showGuide ? (
              <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60 sm:grid-cols-2 lg:grid-cols-4">
                {meta.installGuide.map((row) => (
                  <div key={row.agent} className="space-y-1">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {row.agent}
                    </p>
                    <p className="break-words font-mono text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {row.path}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* ==================== CATEGORY PILLS + SEARCH & FILTER BAR ==================== */}
      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Category Strip (shown in Grid view; By Category view uses the dedicated left rail) */}
        {viewMode === 'grid' ? (
          <div
            className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible"
            role="group"
            aria-label="Filter by category"
          >
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                categoryFilter === 'all'
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <span>All Categories</span>
              <span className="text-[11px] opacity-75 tabular-nums">
                {kindStats.total}
              </span>
            </button>

            {categoriesWithCounts.map(([cat, count]) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(active ? 'all' : cat)}
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span>{cat}</span>
                  <span className="text-[11px] opacity-75 tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Search + Filter Controls Toolbar */}
        <div className="mt-4 space-y-3 rounded-2xl border border-zinc-200/90 bg-zinc-50/70 p-3.5 dark:border-zinc-800/90 dark:bg-zinc-900/40">
          {/* Top row: Search + Dropdown Filters + View Switcher */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={meta.searchPlaceholder}
                aria-label={`Search ${meta.title}`}
                className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-white py-2 pl-9 pr-14 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-800 dark:bg-[#0d0d12] dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400 sm:inline-block">
                  /
                </kbd>
              )}
            </div>

            {/* Selects (all with custom Lucide ChevronDown, zero ugly unicode carets) */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  aria-label="Filter by compatibility status"
                  className="min-h-[40px] appearance-none rounded-xl border border-zinc-200 bg-white py-2 pl-3 pr-8 text-xs font-medium text-zinc-800 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0d0d12] dark:text-zinc-200"
                >
                  <option value="all">All Statuses</option>
                  <option value="ready">Ready to install</option>
                  <option value="partial">Needs tweaks</option>
                  <option value="sse-cursor-only">Needs bridge (older SSE)</option>
                  <option value="native-exists">Official version available</option>
                  <option value="upstream-only">External link only</option>
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
                  aria-hidden="true"
                />
              </div>

              {kind === 'mcp-server' ? (
                <div className="relative">
                  <select
                    value={transportFilter}
                    onChange={(e) => setTransportFilter(e.target.value as TransportFilter)}
                    aria-label="Filter by MCP transport"
                    className="min-h-[40px] appearance-none rounded-xl border border-zinc-200 bg-white py-2 pl-3 pr-8 text-xs font-medium text-zinc-800 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0d0d12] dark:text-zinc-200"
                  >
                    <option value="all">All Connections</option>
                    <option value="stdio">Runs locally (stdio)</option>
                    <option value="streamable-http">Remote web server (HTTP)</option>
                    <option value="sse">Older web server (SSE)</option>
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
                    aria-hidden="true"
                  />
                </div>
              ) : null}

              <div className="relative">
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  aria-label="Sort entries"
                  className="min-h-[40px] appearance-none rounded-xl border border-zinc-200 bg-white py-2 pl-3 pr-8 text-xs font-medium text-zinc-800 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0d0d12] dark:text-zinc-200"
                >
                  <option value="stars">Sort: Most Starred</option>
                  <option value="ready">Sort: Ready First</option>
                  <option value="name">Sort: Name (A–Z)</option>
                  <option value="recent">Sort: Recently Checked</option>
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
                  aria-hidden="true"
                />
              </div>

              {/* View Mode Toggle: By Category (default) vs Grid */}
              <div
                className="inline-flex min-h-[40px] items-center rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-[#0d0d12]"
                role="group"
                aria-label="Display layout"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grouped')}
                  aria-pressed={viewMode === 'grouped'}
                  title="Grouped by category"
                  className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    viewMode === 'grouped'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">By Category</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-pressed={viewMode === 'grid'}
                  title="Grid view"
                  className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Grid</span>
                </button>
              </div>
            </div>
          </div>

          {/* Bottom row: Horizontally scrollable Per-Agent filter strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div
              className="no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto"
              role="group"
              aria-label="Filter per coding agent"
            >
              <span className="shrink-0 pr-1 text-[11.5px] font-medium text-zinc-500 dark:text-zinc-400">
                Agent:
              </span>
              {(
                [
                  { id: 'all', label: 'All', count: kindStats.total },
                  {
                    id: 'antigravity',
                    label: 'Antigravity',
                    count: kindStats.usableAntigravity,
                  },
                  {
                    id: 'cursor',
                    label: 'Cursor',
                    count: kindStats.usableCursor,
                  },
                  {
                    id: 'codex',
                    label: 'Codex',
                    count: kindStats.usableCodex,
                  },
                ] as const
              ).map((opt) => {
                const active = agentFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAgentFilter(opt.id)}
                    className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                        : 'bg-white text-zinc-700 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-100 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-800 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className="text-[11px] opacity-75 tabular-nums">
                      {opt.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="tabular-nums">
                Showing <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{filteredEntries.length}</strong> of{' '}
                {kindStats.total}
              </span>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-[32px] items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* ==================== RESULTS AREA ==================== */}
        <div className="mt-7">
          {filteredEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/70 px-6 py-14 text-center dark:border-zinc-800 dark:bg-zinc-900/30">
              <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                No {meta.title.toLowerCase()} match your current filters
              </p>
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                Try clearing your search query or switching back to All Categories / All Statuses.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-950"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset all filters</span>
              </button>
            </div>
          ) : viewMode === 'grouped' ? (
            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[248px_minmax(0,1fr)]">
              {/* Left Sticky Category Rail */}
              <aside
                className="lg:sticky lg:top-20"
                aria-label="Categories navigation"
              >
                <p className="mb-2.5 hidden px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 lg:block">
                  Categories
                </p>

                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('all')}
                    className={`group flex min-h-[38px] shrink-0 items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors lg:w-full ${
                      categoryFilter === 'all'
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                        : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <span className="whitespace-nowrap">All Categories</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
                        categoryFilter === 'all'
                          ? 'bg-white/20 text-white dark:bg-zinc-900/15 dark:text-zinc-950'
                          : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                      }`}
                    >
                      {kindStats.total}
                    </span>
                  </button>

                  {categoriesWithCounts.map(([cat, count]) => {
                    const isActive = categoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(isActive ? 'all' : cat)}
                        className={`flex min-h-[38px] shrink-0 items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors lg:w-full ${
                          isActive
                            ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                            : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                        }`}
                      >
                        <span className="truncate whitespace-nowrap">{cat}</span>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
                            isActive
                              ? 'bg-white/20 text-white dark:bg-zinc-900/15 dark:text-zinc-950'
                              : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </aside>

              {/* Right Column: Horizontal Stacked Rows Grouped by Category */}
              <div className="min-w-0 space-y-7">
                {groupedEntries.map(([category, items]) => {
                  const readyInGroup = items.filter(
                    (i) => i.compatibility.overallStatus === 'ready',
                  ).length;
                  return (
                    <section key={category} className="space-y-2.5">
                      <div className="flex items-baseline justify-between gap-3 px-1">
                        <div className="flex items-baseline gap-2.5">
                          <h2 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                            {category}
                          </h2>
                          <span className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
                            {items.length} {items.length === 1 ? 'entry' : 'entries'}
                          </span>
                        </div>
                        <span className="text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                          {readyInGroup} ready
                        </span>
                      </div>

                      <div className="overflow-hidden rounded-2xl border border-zinc-200/90 bg-white divide-y divide-zinc-200/80 dark:border-zinc-800 dark:bg-[#111116] dark:divide-zinc-800/80">
                        {items.map((entry) => (
                          <CatalogRow
                            key={entry.id}
                            plugin={entry}
                            defaultAgentTab={defaultAgentTab}
                            onSelectAgentTab={onSelectPreferredAgent}
                            onInspect={onInspect}
                            onNotify={onNotify}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-8">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {displayedGridEntries.map((entry) => (
                  <PluginCard
                    key={entry.id}
                    plugin={entry}
                    defaultAgentTab={defaultAgentTab}
                    onSelectAgentTab={onSelectPreferredAgent}
                    onInspect={onInspect}
                    onNotify={onNotify}
                  />
                ))}
              </div>

              {filteredEntries.length > visibleLimit ? (
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 18)}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-zinc-300 bg-white px-5 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    <span>
                      Load more ({filteredEntries.length - visibleLimit} remaining)
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit(filteredEntries.length)}
                    className="inline-flex min-h-[40px] items-center rounded-xl px-3 py-2 text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                  >
                    Show all {filteredEntries.length}
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
