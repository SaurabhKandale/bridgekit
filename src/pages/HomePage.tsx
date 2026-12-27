import {
  ArrowRight,
  ArrowUpRight,
  Blocks,
  BookOpen,
  Check,
  Copy,
  Cpu,
  Minus,
  Search,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AppRoute } from '../components/Navbar.tsx';
import { formatStars } from '../components/PluginCard.tsx';
import { OverallStatusBadge, ToolStatusPill } from '../components/StatusBadges.tsx';
import type { CatalogFile, CatalogPlugin, EntryKind, PluginCategory } from '../types/catalog.ts';

const ALL_CATEGORIES: PluginCategory[] = [
  'Developer Tools',
  'Databases & Data',
  'Cloud & DevOps',
  'Design & Frontend',
  'Productivity & Docs',
  'Testing & QA',
  'Security & Compliance',
  'AI & Research',
];

interface CompatibilityExample {
  id: 'hooks' | 'sse' | 'native';
  index: string;
  label: string;
  summary: string;
  fileBefore: string;
  fileAfter: string;
  beforeLines: string[];
  afterLines: string[];
  verdict: string;
}

const COMPATIBILITY_EXAMPLES: CompatibilityExample[] = [
  {
    id: 'hooks',
    index: '01',
    label: 'Automatic scripts (hooks) built for Claude Code',
    summary:
      'Some plugins run automatic helper scripts ("hooks") when files change. Claude Code stores them in a nested format that other editors do not read directly.',
    fileBefore: 'Original Claude setup (hooks/hooks.json)',
    fileAfter: 'Updated setup for Antigravity (hooks.json)',
    beforeLines: [
      '{',
      '  "hooks": {',
      '    "PostToolUse": [{',
      '      "matcher": "Edit|Write|Bash",',
      '      "command": "${CLAUDE_PLUGIN_ROOT}/scripts/lint.sh"',
      '    }]',
      '  }',
      '}',
    ],
    afterLines: [
      '{',
      '  "lintGuard": {',
      '    "postToolUse": [{',
      '      "matcher": "edit_file|write_file|run_command",',
      '      "command": "./scripts/lint.sh"',
      '    }]',
      '  }',
      '}',
    ],
    verdict: 'Marked "Needs tweaks" with clear, step-by-step instructions to adapt it.',
  },
  {
    id: 'sse',
    index: '02',
    label: 'Older web server connections (Server-Sent Events)',
    summary:
      'A few older tool servers still use Server-Sent Events (SSE). Cursor supports them directly, while Antigravity and Codex need a small local bridge command.',
    fileBefore: 'Original older web server (.mcp.json)',
    fileAfter: 'Ready-to-run bridge command (Antigravity & Codex)',
    beforeLines: [
      '{',
      '  "mcpServers": {',
      '    "datadog": {',
      '      "type": "sse",',
      '      "url": "https://mcp.datadoghq.example/v1/sse"',
      '    }',
      '  }',
      '}',
    ],
    afterLines: [
      '{',
      '  "mcpServers": {',
      '    "datadog": {',
      '      "command": "npx",',
      '      "args": ["-y", "mcp-remote", "https://mcp.datadoghq.example/v1/sse"]',
      '    }',
      '  }',
      '}',
    ],
    verdict: 'Marked "Needs bridge" and automatically generates the bridge snippet for you.',
  },
  {
    id: 'native',
    index: '03',
    label: 'Tools that already have an official built-in version',
    summary:
      'Popular services like GitHub, Supabase, or Sentry already have official integrations inside Antigravity or Cursor, so you do not need to set up a copy manually.',
    fileBefore: 'Installing a community copy manually',
    fileAfter: 'Bridgekit links straight to the official listing',
    beforeLines: [
      '# Guessing whether your editor already includes it...',
      'git clone https://github.com/org/github-claude-wrapper',
      '# Extra setup, duplicate tools, and manual updates',
    ],
    afterLines: [
      'Official version found:',
      '  Antigravity → Built-in Marketplace listing',
      '  Cursor      → Official Cursor Directory listing',
    ],
    verdict: 'Marked "Official version" and points you straight to the built-in option.',
  },
];

const DIFFERENCE_ROWS = [
  {
    area: 'Multi-agent installs',
    standard: 'Focused on a single editor or raw GitHub links you have to translate yourself.',
    bridgekit:
      'Formats ready-to-paste commands and configs for Antigravity, Cursor, Claude Code, and Codex, and remembers your preferred agent.',
  },
  {
    area: 'Compatibility checks',
    standard: 'Lists tools without checking them, so broken hooks or older connections fail after install.',
    bridgekit:
      'Flags Claude-only hooks, legacy SSE bridges, and official built-in equivalents before you copy anything.',
  },
  {
    area: 'Requirements & safety',
    standard: 'Hides runtime dependencies, API keys, and local shell scripts inside long README files.',
    bridgekit:
      'Shows prerequisites (Node, Python, Docker), required env vars, trust tier, and local script warnings upfront.',
  },
  {
    area: 'Stacks & live conversion',
    standard: 'Requires copying and configuring tools one by one with no way to test custom files.',
    bridgekit:
      'Includes 1-click Starter Stacks with merged configs plus a browser Config & Repo Converter for any tool.',
  },
  {
    area: 'Built for AI agents',
    standard: 'Designed only for manual browsing in a web tab.',
    bridgekit:
      'Publishes a free, zero-auth catalog.json, llms.txt, and 1-click Agent prompts so your editor can search and install directly.',
  },
];

const AGENT_MATRIX = [
  {
    kind: 'Plugins (full bundles)',
    antigravity: 'agy plugin install <url>',
    cursor: '1-click link + .cursor/rules/',
    claude: 'claude plugin install <name>',
    codex: 'codex mcp add + ~/.codex/skills/',
  },
  {
    kind: 'Skills (instruction guides)',
    antigravity: '~/.gemini/config/skills/<name>/',
    cursor: '.cursor/rules/<name>.mdc',
    claude: '~/.claude/skills/<name>/',
    codex: '~/.codex/skills/<name>/',
  },
  {
    kind: 'MCP Servers (external tools)',
    antigravity: '~/.gemini/config/mcp_config.json',
    cursor: '1-click link or .cursor/mcp.json',
    claude: 'claude mcp add <name>',
    codex: 'codex mcp add or config.toml',
  },
];

interface HomePageProps {
  catalog: CatalogFile;
  onNavigate: (route: AppRoute, params?: { category?: PluginCategory }) => void;
  onInspect: (plugin: CatalogPlugin) => void;
  onOpenSearch: () => void;
  onNotify: (message: string) => void;
}

function getTopEntries(
  plugins: CatalogPlugin[],
  kind: EntryKind,
  limit = 6,
): CatalogPlugin[] {
  return [...plugins]
    .filter((p) => p.kind === kind && p.compatibility.overallStatus !== 'upstream-only')
    .sort((a, b) => {
      const featDiff = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
      if (featDiff !== 0) return featDiff;
      if (b.stars !== a.stars) return b.stars - a.stars;
      return a.displayName.localeCompare(b.displayName);
    })
    .slice(0, limit);
}

function getStatusMeaning(status: CatalogPlugin['compatibility']['overallStatus']): {
  shortNote: string;
  title: string;
  detail: string;
  strokeClass: string;
  dotClass: string;
  borderClass: string;
} {
  switch (status) {
    case 'ready':
      return {
        shortNote: 'Standard setup, no issues',
        title: 'Install & run right away',
        detail: 'Works out of the box in your coding agent.',
        strokeClass: 'text-emerald-500',
        dotClass: 'bg-emerald-500',
        borderClass: 'border-emerald-500/60',
      };
    case 'partial':
      return {
        shortNote: 'Includes Claude-only scripts',
        title: 'Works with a quick edit',
        detail: 'Core tool works; scripts need a small tweak.',
        strokeClass: 'text-amber-500',
        dotClass: 'bg-amber-500',
        borderClass: 'border-amber-500/60',
      };
    case 'sse-cursor-only':
      return {
        shortNote: 'Older web connection (SSE)',
        title: 'Needs a bridge on some agents',
        detail: 'Direct in Cursor; bridge snippet ready for others.',
        strokeClass: 'text-sky-500',
        dotClass: 'bg-sky-500',
        borderClass: 'border-sky-500/60',
      };
    case 'native-exists':
      return {
        shortNote: 'Already built into editor',
        title: 'Official version available',
        detail: 'Links straight to the built-in marketplace.',
        strokeClass: 'text-sky-500',
        dotClass: 'bg-sky-500',
        borderClass: 'border-sky-500/60',
      };
    case 'upstream-only':
      return {
        shortNote: 'Vendor login or restricted license',
        title: 'External link only',
        detail: 'Opens the official repo instead of copying.',
        strokeClass: 'text-zinc-400',
        dotClass: 'bg-zinc-400',
        borderClass: 'border-zinc-400/60',
      };
  }
}

export function HomePage({
  catalog,
  onNavigate,
  onInspect,
  onOpenSearch,
  onNotify,
}: HomePageProps) {
  const [activeExampleId, setActiveExampleId] = useState<CompatibilityExample['id']>('hooks');
  const [topTab, setTopTab] = useState<EntryKind>('plugin');
  const [apiTab, setApiTab] = useState<'agent' | 'terminal'>('agent');
  const [copiedApi, setCopiedApi] = useState(false);

  const previewSamples = useMemo(() => {
    const byId = new Map(catalog.plugins.map((p) => [p.id, p]));
    return [
      byId.get('context7-mcp') ?? byId.get('filesystem-mcp'),
      byId.get('hookify') ?? byId.get('pr-review-toolkit'),
      byId.get('datadog-metrics-sse') ?? byId.get('legacy-jira-sse'),
      byId.get('github-official') ?? byId.get('netlify-deploy'),
    ].filter((item): item is CatalogPlugin => Boolean(item));
  }, [catalog.plugins]);

  const topItemsByTab = useMemo(
    () => ({
      plugin: getTopEntries(catalog.plugins, 'plugin', 6),
      skill: getTopEntries(catalog.plugins, 'skill', 6),
      'mcp-server': getTopEntries(catalog.plugins, 'mcp-server', 6),
    }),
    [catalog.plugins],
  );

  const categoryBreakdown = useMemo(() => {
    return ALL_CATEGORIES.map((category) => {
      const items = catalog.plugins.filter((p) => p.category === category);
      const pluginsCount = items.filter((p) => p.kind === 'plugin').length;
      const skillsCount = items.filter((p) => p.kind === 'skill').length;
      const mcpCount = items.filter((p) => p.kind === 'mcp-server').length;
      const primaryRoute: AppRoute =
        pluginsCount >= skillsCount && pluginsCount >= mcpCount
          ? 'plugins'
          : mcpCount >= skillsCount
            ? 'mcp'
            : 'skills';
      return {
        category,
        total: items.length,
        pluginsCount,
        skillsCount,
        mcpCount,
        primaryRoute,
      };
    }).sort((a, b) => b.total - a.total);
  }, [catalog.plugins]);

  const activeExample =
    COMPATIBILITY_EXAMPLES.find((d) => d.id === activeExampleId) ?? COMPATIBILITY_EXAMPLES[0]!;
  const activeTopItems = topItemsByTab[topTab];
  const activeTopRoute: AppRoute =
    topTab === 'plugin' ? 'plugins' : topTab === 'skill' ? 'skills' : 'mcp';
  const activeTopCount =
    topTab === 'plugin'
      ? catalog.stats.pluginsCount
      : topTab === 'skill'
        ? catalog.stats.skillsCount
        : catalog.stats.mcpServersCount;

  const catalogUrl =
    typeof window !== 'undefined'
      ? new URL('./catalog.json', window.location.href).href
      : 'https://<your-site>/catalog.json';

  const apiSnippets = {
    agent: `Open ${catalogUrl}, find database tools that are ready to install in my coding agent, and show me the setup command.`,
    terminal: `curl -s ${catalogUrl} | jq '.plugins[] | select(.kind=="mcp-server" and .compatibility.overallStatus=="ready") | {name, stars}'`,
  };

  async function handleCopyApiSnippet() {
    const text = apiSnippets[apiTab];
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedApi(true);
    onNotify(apiTab === 'agent' ? 'Copied AI agent prompt' : 'Copied terminal command');
    window.setTimeout(() => setCopiedApi(false), 1800);
  }

  return (
    <div>
      {/* ==================== 1. FULL-VIEWPORT HERO ==================== */}
      <section className="bg-hero-grid relative flex min-h-[calc(100dvh-61px)] flex-col justify-between border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div className="mx-auto flex w-full max-w-7xl flex-1 items-center px-4 py-16 sm:px-6 lg:py-20">
          <div className="grid w-full grid-cols-1 items-center gap-14 lg:grid-cols-12 lg:gap-12">
            {/* Left: Clear, Welcoming Product Pitch */}
            <div className="space-y-8 lg:col-span-6">
              <div className="animate-hero-1 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                <span>{catalog.totalPlugins}+ plugins, skills &amp; MCP servers, ready to install</span>
              </div>

              <h1 className="animate-hero-1 text-[34px] font-bold leading-[1.08] tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-5xl lg:text-[48px]">
                Find and install AI coding tools in{' '}
                <span className="underline decoration-indigo-500/70 decoration-[3px] underline-offset-[6px]">
                  any coding agent
                </span>
                .
              </h1>

              <p className="animate-hero-2 max-w-lg text-[16.5px] leading-[1.75] text-zinc-600 dark:text-zinc-400">
                Search over 100 Claude plugins, step-by-step skills, and Model Context Protocol
                (MCP) servers in one place. Copy ready-to-run setup commands for Antigravity,
                Cursor, Claude Code, or Codex, and see compatibility notes before you install.
              </p>

              <div className="animate-hero-3 flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('plugins')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-zinc-950 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-950"
                >
                  <span>Browse Directory</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onOpenSearch}
                  className="inline-flex min-h-[44px] items-center gap-2.5 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
                >
                  <Search className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                  <span>Search {catalog.totalPlugins} tools</span>
                  <kbd className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400">
                    Ctrl K
                  </kbd>
                </button>
              </div>
            </div>

            {/* Right: Clear Status Guide Card with External Callout Arrows */}
            <div className="animate-hero-3 lg:col-span-6">
              <div>
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                  <div className="flex items-center justify-between gap-2 rounded-t-2xl border border-b-0 border-zinc-200 bg-zinc-50 px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/90">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Built-in Compatibility Check
                      </span>
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Click any row
                    </span>
                  </div>
                  <div className="hidden items-end pb-2.5 pl-[56px] md:flex">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                      What each badge means
                    </span>
                  </div>
                </div>

                <div>
                  {previewSamples.map((sample, idx) => {
                    const info = getStatusMeaning(sample.compatibility.overallStatus);
                    const isLast = idx === previewSamples.length - 1;
                    return (
                      <div
                        key={sample.id}
                        className="grid grid-cols-1 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] md:items-center"
                      >
                        <button
                          type="button"
                          onClick={() => onInspect(sample)}
                          className={`group flex w-full flex-col gap-2.5 border-x border-t border-zinc-200 bg-white px-5 py-[18px] text-left transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#15151b] dark:hover:bg-zinc-800/50 ${
                            isLast
                              ? 'rounded-b-2xl border-b shadow-[0_12px_28px_-10px_rgba(15,23,42,0.16)] dark:shadow-[0_16px_32px_-10px_rgba(0,0,0,0.85)]'
                              : ''
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-4">
                            <div className="min-w-0">
                              <span className="block truncate text-[13px] font-semibold text-zinc-900 group-hover:text-indigo-600 dark:text-zinc-100 dark:group-hover:text-indigo-400">
                                {sample.displayName.replace(/\s*\(.*\)\s*$/, '')}
                              </span>
                              <span className="mt-1 block truncate text-[11.5px] text-zinc-500 dark:text-zinc-400">
                                {info.shortNote}
                              </span>
                            </div>
                            <div className="shrink-0">
                              <OverallStatusBadge status={sample.compatibility.overallStatus} />
                            </div>
                          </div>

                          {/* Mobile inline badge explanation (replaces floating arrows below card) */}
                          <div
                            className={`border-l-2 pl-2.5 text-[11.5px] leading-snug text-zinc-500 dark:text-zinc-400 md:hidden ${info.borderClass}`}
                          >
                            <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                              {info.title}:
                            </span>{' '}
                            {info.detail}
                          </div>
                        </button>

                        <div className="hidden items-center md:flex">
                          <div className="relative flex w-11 shrink-0 items-center" aria-hidden="true">
                            <span className={`-ml-[3px] h-1.5 w-1.5 shrink-0 rounded-full ${info.dotClass}`} />
                            <svg
                              className={`h-3 flex-1 ${info.strokeClass}`}
                              viewBox="0 0 36 12"
                              fill="none"
                              preserveAspectRatio="none"
                            >
                              <line
                                x1="0"
                                y1="6"
                                x2="31"
                                y2="6"
                                stroke="currentColor"
                                strokeWidth="1.25"
                                strokeDasharray="3 2.5"
                              />
                              <path
                                d="M27.5 2.5L32.5 6L27.5 9.5"
                                stroke="currentColor"
                                strokeWidth="1.35"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </div>
                          <div className="min-w-0 pl-3">
                            <p className="text-[13px] font-semibold leading-tight text-zinc-900 dark:text-zinc-100">
                              {info.title}
                            </p>
                            <p className="mt-1 text-xs leading-snug text-zinc-500 dark:text-zinc-400">
                              {info.detail}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom catalog strip: explains each tool type clearly in plain English */}
        <div className="animate-hero-4 border-t border-zinc-200/80 bg-white/70 backdrop-blur-sm dark:border-zinc-800/80 dark:bg-[#09090d]/70">
          <div className="mx-auto grid max-w-7xl grid-cols-1 divide-y divide-zinc-200/80 px-4 dark:divide-zinc-800/80 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-6">
            {(
              [
                {
                  route: 'plugins',
                  label: 'Plugins',
                  count: catalog.stats.pluginsCount,
                  icon: Blocks,
                  iconClass: 'text-indigo-600 dark:text-indigo-400',
                  blurb: 'Tool bundles for code review, LSPs & workflows',
                },
                {
                  route: 'skills',
                  label: 'Skills',
                  count: catalog.stats.skillsCount,
                  icon: BookOpen,
                  iconClass: 'text-violet-600 dark:text-violet-400',
                  blurb: 'Step-by-step SKILL.md guides for your agent',
                },
                {
                  route: 'mcp',
                  label: 'MCP Servers',
                  count: catalog.stats.mcpServersCount,
                  icon: Cpu,
                  iconClass: 'text-sky-600 dark:text-sky-400',
                  blurb: 'Live tools for databases, browsers & docs',
                },
              ] as const
            ).map((entry) => {
              const Icon = entry.icon;
              return (
                <button
                  key={entry.route}
                  type="button"
                  onClick={() => onNavigate(entry.route)}
                  className="group flex items-center justify-between gap-4 py-6 text-left transition-colors sm:px-8 sm:first:pl-0 sm:last:pr-0"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <Icon className={`h-[18px] w-[18px] shrink-0 ${entry.iconClass}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-semibold text-zinc-950 transition-colors group-hover:text-indigo-600 dark:text-zinc-50 dark:group-hover:text-indigo-400">
                          {entry.label}
                        </span>
                        <span className="text-xs font-medium text-zinc-500 tabular-nums dark:text-zinc-400">
                          {entry.count}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-zinc-500 dark:text-zinc-400">
                        {entry.blurb}
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-1 group-hover:text-zinc-900 dark:group-hover:text-zinc-100"
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ==================== 2. MOST POPULAR TOOLS (DISCOVERY FIRST!) ==================== */}
      <section className="border-b border-zinc-200/80 py-20 dark:border-zinc-800/80">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Start exploring
              </span>
              <h2 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-3xl">
                Most popular tools
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Ranked by GitHub stars. Click any tool to see what it does and copy its setup
                command.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
                role="tablist"
                aria-label="Popular tool type"
              >
                {(
                  [
                    { id: 'plugin', label: 'Plugins', count: catalog.stats.pluginsCount },
                    { id: 'skill', label: 'Skills', count: catalog.stats.skillsCount },
                    { id: 'mcp-server', label: 'MCP Servers', count: catalog.stats.mcpServersCount },
                  ] as const
                ).map((t) => {
                  const active = topTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTopTab(t.id)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                          : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      <span>{t.label}</span>
                      <span className="text-[11px] opacity-70 tabular-nums">
                        {t.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => onNavigate('stacks')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-500/5 dark:border-zinc-800 dark:bg-zinc-900 dark:text-indigo-400 dark:hover:bg-zinc-800"
              >
                <span>Starter Stacks</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate(activeTopRoute)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <span>View all {activeTopCount}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-8 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111116]">
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {activeTopItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="group flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50 sm:px-5 lg:grid lg:grid-cols-12 lg:items-center lg:gap-4"
                >
                  <div className="flex min-w-0 items-start gap-3.5 lg:col-span-5">
                    <span className="mt-0.5 w-6 shrink-0 text-xs font-medium text-zinc-400 tabular-nums dark:text-zinc-600">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onInspect(item)}
                        className="block truncate text-left text-sm font-semibold text-zinc-950 transition-colors hover:text-indigo-600 dark:text-zinc-50 dark:hover:text-indigo-400"
                      >
                        {item.displayName}
                      </button>
                      <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pl-9 lg:col-span-3 lg:justify-between lg:pl-0">
                    <span className="truncate rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      {item.category}
                    </span>
                    <span
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-zinc-600 tabular-nums dark:text-zinc-400"
                      title={`${item.stars.toLocaleString()} GitHub stars`}
                    >
                      <Star
                        className="h-3.5 w-3.5 fill-amber-400/80 text-amber-500 dark:text-amber-400"
                        aria-hidden="true"
                      />
                      {formatStars(item.stars)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4 pl-9 lg:col-span-4 lg:pl-0">
                    <div className="grid flex-1 grid-cols-3 divide-x divide-zinc-200 dark:divide-zinc-800">
                      <div className="pr-2">
                        <ToolStatusPill
                          toolLabel="Antigravity"
                          status={item.compatibility.antigravityStatus}
                          nativeUrl={item.nativeStatus.antigravityUrl}
                          stacked
                        />
                      </div>
                      <div className="px-2">
                        <ToolStatusPill
                          toolLabel="Cursor"
                          status={item.compatibility.cursorStatus}
                          nativeUrl={item.nativeStatus.cursorUrl}
                          stacked
                        />
                      </div>
                      <div className="pl-2">
                        <ToolStatusPill
                          toolLabel="Codex"
                          status={item.compatibility.codexStatus}
                          stacked
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspect(item)}
                      className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
                    >
                      <span>Install</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 3. HOW IT WORKS + INSTALL PATHS GUIDE ==================== */}
      <section className="border-b border-zinc-200/80 bg-zinc-50/60 py-20 dark:border-zinc-800/80 dark:bg-[#0c0c10]">
        <div className="mx-auto max-w-7xl space-y-14 px-4 sm:px-6">
          <div className="space-y-8">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div className="max-w-xl space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  How Bridgekit works
                </span>
                <h2 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-3xl">
                  Checked for setup, requirements &amp; safety before listing
                </h2>
              </div>
              <p className="text-xs font-medium text-zinc-500 tabular-nums dark:text-zinc-400">
                {catalog.stats.readyCount} ready right away · {catalog.stats.partialCount} need small
                tweaks · {catalog.stats.sseCursorOnlyCount} need a bridge ·{' '}
                {catalog.stats.nativeExistsCount} built-in
              </p>
            </div>

            <div className="grid grid-cols-1 divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800 md:grid-cols-3 md:divide-x md:divide-y-0">
              <div className="py-6 md:py-7 md:pr-8">
                <span className="text-xs font-semibold tracking-wider text-zinc-400 dark:text-zinc-500">
                  STEP 01
                </span>
                <h3 className="mt-3 text-base font-semibold text-zinc-950 dark:text-zinc-50">
                  Tracks open-source repositories
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Collects plugins, instruction guides (skills), and external tool servers from
                  official Anthropic, Model Context Protocol, and community GitHub repositories at
                  exact commit snapshots.
                </p>
              </div>

              <div className="py-6 md:px-8 md:py-7">
                <span className="text-xs font-semibold tracking-wider text-zinc-400 dark:text-zinc-500">
                  STEP 02
                </span>
                <h3 className="mt-3 text-base font-semibold text-zinc-950 dark:text-zinc-50">
                  Checked for compatibility &amp; prerequisites
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Our static analyzer checks manifest validity, system requirements (Node, Python,
                  Docker, OS), local script usage, trust tier, and cross-agent compatibility before
                  publishing.
                </p>
              </div>

              <div className="py-6 md:py-7 md:pl-8">
                <span className="text-xs font-semibold tracking-wider text-zinc-400 dark:text-zinc-500">
                  STEP 03
                </span>
                <h3 className="mt-3 text-base font-semibold text-zinc-950 dark:text-zinc-50">
                  Published with 1-click installs
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Ships ready-to-paste setup commands for Antigravity, Cursor, Claude Code, and
                  OpenAI Codex, plus a free public JSON list your coding agent can search directly.
                </p>
              </div>
            </div>
          </div>

          {/* Beginner-Friendly Reference Table: Where Each Tool Goes */}
          <div className="space-y-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Quick reference
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Every coding agent stores plugins, guides, and tool servers in a slightly different
                folder. Bridgekit formats the exact command for you.
              </p>
            </div>
            {/* Mobile stacked cards (zero off-screen columns) */}
            <div className="space-y-3 md:hidden">
              {AGENT_MATRIX.map((row) => (
                <div
                  key={row.kind}
                  className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111116]"
                >
                  <p className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                    {row.kind}
                  </p>
                  <dl className="mt-3 space-y-2 text-[11.5px]">
                    <div>
                      <dt className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Google Antigravity
                      </dt>
                      <dd className="mt-0.5 break-all font-mono text-zinc-800 dark:text-zinc-200">
                        {row.antigravity}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Cursor
                      </dt>
                      <dd className="mt-0.5 break-all font-mono text-zinc-800 dark:text-zinc-200">
                        {row.cursor}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Claude Code
                      </dt>
                      <dd className="mt-0.5 break-all font-mono text-zinc-700 dark:text-zinc-300">
                        {row.claude}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        OpenAI Codex
                      </dt>
                      <dd className="mt-0.5 break-all font-mono text-zinc-700 dark:text-zinc-300">
                        {row.codex}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111116] md:block">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
                    <th className="px-4 py-3">Tool Type</th>
                    <th className="px-4 py-3">Google Antigravity</th>
                    <th className="px-4 py-3">Cursor</th>
                    <th className="px-4 py-3">Claude Code</th>
                    <th className="px-4 py-3">OpenAI Codex</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-mono text-[11.5px] dark:divide-zinc-800/80">
                  {AGENT_MATRIX.map((row) => (
                    <tr key={row.kind} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-900/30">
                      <td className="px-4 py-3 font-sans text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {row.kind}
                      </td>
                      <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                        {row.antigravity}
                      </td>
                      <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">{row.cursor}</td>
                      <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">{row.claude}</td>
                      <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">{row.codex}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 4. COMPATIBILITY SAFETY NET (IF ANY CONFLICTS EXIST) ==================== */}
      <section className="border-b border-zinc-200/80 py-20 dark:border-zinc-800/80">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-start">
            <div className="space-y-6 lg:col-span-5">
              <div className="space-y-2.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Built-in safety checks
                </span>
                <h2 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-3xl">
                  When a tool needs a small tweak, we tell you upfront
                </h2>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Over 80% of tools work right away. For the few that rely on Claude-specific
                  formats or older connections, Bridgekit shows the fix upfront so you never copy a
                  config and wonder why your editor silently ignores it.
                </p>
              </div>

              <div className="divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {COMPATIBILITY_EXAMPLES.map((scenario) => {
                  const isSelected = scenario.id === activeExample.id;
                  return (
                    <button
                      key={scenario.id}
                      type="button"
                      onClick={() => setActiveExampleId(scenario.id)}
                      className={`group flex w-full items-start gap-3.5 py-4 text-left transition-colors ${
                        isSelected
                          ? 'text-zinc-950 dark:text-zinc-50'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      <span
                        className={`mt-0.5 text-xs font-semibold tabular-nums ${
                          isSelected
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-zinc-400 dark:text-zinc-600'
                        }`}
                      >
                        {scenario.index}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{scenario.label}</p>
                        {isSelected ? (
                          <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                            {scenario.summary}
                          </p>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-[#101015]">
                <div className="border-b border-zinc-200 dark:border-zinc-800">
                  <div className="flex items-center justify-between border-b border-zinc-200/80 bg-zinc-50 px-4 py-2 dark:border-zinc-800/80 dark:bg-zinc-900/70">
                    <span className="font-mono text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      {activeExample.fileBefore}
                    </span>
                    <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      Before
                    </span>
                  </div>
                  <pre className="overflow-x-auto bg-rose-500/[0.03] px-4 py-3.5 font-mono text-[12px] leading-relaxed text-zinc-800 dark:bg-rose-500/[0.05] dark:text-zinc-300">
                    {activeExample.beforeLines.map((line, i) => (
                      <div key={i} className="flex gap-3">
                        <span className="select-none text-rose-500/70">-</span>
                        <span>{line}</span>
                      </div>
                    ))}
                  </pre>
                </div>

                <div>
                  <div className="flex items-center justify-between border-b border-zinc-200/80 bg-zinc-50 px-4 py-2 dark:border-zinc-800/80 dark:bg-zinc-900/70">
                    <span className="font-mono text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      {activeExample.fileAfter}
                    </span>
                    <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      Recommended fix
                    </span>
                  </div>
                  <pre className="overflow-x-auto bg-emerald-500/[0.03] px-4 py-3.5 font-mono text-[12px] leading-relaxed text-zinc-900 dark:bg-emerald-500/[0.05] dark:text-zinc-100">
                    {activeExample.afterLines.map((line, i) => (
                      <div key={i} className="flex gap-3">
                        <span className="select-none text-emerald-500/80">+</span>
                        <span>{line}</span>
                      </div>
                    ))}
                  </pre>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 bg-zinc-50/80 px-4 py-2.5 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
                  <span>→ {activeExample.verdict}</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('convert')}
                    className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    <span>Try the live Converter</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 5. HOW BRIDGEKIT DIFFERS FROM NORMAL MARKETPLACES ==================== */}
      <section className="border-b border-zinc-200/80 bg-zinc-50/60 py-20 dark:border-zinc-800/80 dark:bg-[#0c0c10]">
        <div className="mx-auto max-w-7xl space-y-8 px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-xl space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Why Bridgekit
              </span>
              <h2 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-3xl">
                Built as a compatibility layer, not just another tool list
              </h2>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Most tool marketplaces scrape GitHub links and leave setup to guesswork. Bridgekit
                focuses on whether a tool actually works in your editor before you install it.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('stacks')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <span>Explore Starter Stacks</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('convert')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-950"
              >
                <span>Open Converter</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Mobile stacked comparison cards (both columns always visible) */}
          <div className="space-y-3 md:hidden">
            {DIFFERENCE_ROWS.map((row) => (
              <div
                key={row.area}
                className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111116]"
              >
                <p className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">{row.area}</p>
                <div className="mt-3 space-y-2.5 text-xs">
                  <div className="flex items-start gap-2 text-zinc-500 dark:text-zinc-400">
                    <Minus
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400 dark:text-zinc-600"
                      aria-hidden="true"
                    />
                    <div>
                      <span className="font-medium text-zinc-600 dark:text-zinc-400">
                        Typical marketplaces:{' '}
                      </span>
                      <span className="leading-relaxed">{row.standard}</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-zinc-800 dark:text-zinc-200">
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <div>
                      <span className="font-semibold text-zinc-950 dark:text-zinc-50">
                        Bridgekit:{' '}
                      </span>
                      <span className="leading-relaxed">{row.bridgekit}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop comparison table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111116] md:block">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
                  <th className="w-[22%] px-5 py-3.5">What matters</th>
                  <th className="w-[38%] px-5 py-3.5">Typical tool marketplaces</th>
                  <th className="w-[40%] px-5 py-3.5 text-zinc-950 dark:text-zinc-50">Bridgekit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs dark:divide-zinc-800/80">
                {DIFFERENCE_ROWS.map((row) => (
                  <tr key={row.area} className="align-top">
                    <td className="px-5 py-4 font-semibold text-zinc-900 dark:text-zinc-100">
                      {row.area}
                    </td>
                    <td className="px-5 py-4 text-zinc-500 dark:text-zinc-400">
                      <div className="flex items-start gap-2.5">
                        <Minus
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400 dark:text-zinc-600"
                          aria-hidden="true"
                        />
                        <span className="leading-relaxed">{row.standard}</span>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-zinc-800 dark:text-zinc-200">
                      <div className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span className="leading-relaxed">{row.bridgekit}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ==================== 6. LET YOUR AGENT SEARCH + BROWSE BY CATEGORY ==================== */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-6">
              <div className="space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Built for AI agents too
                </span>
                <h2 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                  Let your coding agent search &amp; install for you
                </h2>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  The entire directory is also published as a free, open{' '}
                  <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs dark:bg-zinc-800">
                    catalog.json
                  </code>{' '}
                  data file. Paste this prompt into your AI chat, or query it from your terminal,
                  with no account or sign-in required.
                </p>
              </div>

              <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#101015]">
                <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/70">
                  <div className="inline-flex items-center gap-1" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={apiTab === 'agent'}
                      onClick={() => setApiTab('agent')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        apiTab === 'agent'
                          ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-100'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      Ask your AI agent
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={apiTab === 'terminal'}
                      onClick={() => setApiTab('terminal')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        apiTab === 'terminal'
                          ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-100'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      Terminal command
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyApiSnippet()}
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white transition-opacity hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-950"
                  >
                    {copiedApi ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400 dark:text-emerald-600" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                <pre className="overflow-x-auto whitespace-pre-wrap break-words px-4 py-4 font-mono text-[12px] leading-relaxed text-zinc-800 dark:text-zinc-200">
                  <code>{apiSnippets[apiTab]}</code>
                </pre>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-6">
              <div className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Browse by topic
                </span>
                <h2 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                  8 categories covered
                </h2>
              </div>

              <div className="divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {categoryBreakdown.map((cat) => (
                  <button
                    key={cat.category}
                    type="button"
                    onClick={() => onNavigate(cat.primaryRoute, { category: cat.category })}
                    className="group flex w-full items-center justify-between gap-4 py-3 text-left transition-colors hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="truncate text-sm font-medium text-zinc-900 group-hover:text-indigo-600 dark:text-zinc-100 dark:group-hover:text-indigo-400">
                        {cat.category}
                      </span>
                      <span className="hidden text-xs text-zinc-400 tabular-nums dark:text-zinc-500 sm:inline">
                        {cat.pluginsCount} {cat.pluginsCount === 1 ? 'plugin' : 'plugins'} ·{' '}
                        {cat.skillsCount} {cat.skillsCount === 1 ? 'skill' : 'skills'} ·{' '}
                        {cat.mcpCount} {cat.mcpCount === 1 ? 'MCP server' : 'MCP servers'}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs font-medium text-zinc-500 tabular-nums dark:text-zinc-400">
                        {cat.total}
                      </span>
                      <ArrowRight
                        className="h-3.5 w-3.5 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-900 dark:group-hover:text-zinc-100"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
