import {
  AlertTriangle,
  BadgeCheck,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  ExternalLink,
  GitCommitHorizontal,
  Info,
  KeyRound,
  Layers,
  Link2,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal,
  Webhook,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AgentTarget, CatalogPlugin, McpTransport } from '../types/catalog.ts';
import { safeCursorDeeplink, safeHttpUrl } from '../utils/security.ts';
import { formatStars } from './PluginCard.tsx';
import { EntryKindBadge, OverallStatusBadge, ToolStatusPill } from './StatusBadges.tsx';

interface PluginDetailModalProps {
  plugin: CatalogPlugin | null;
  preferredAgent: AgentTarget;
  onSelectPreferredAgent: (agent: AgentTarget) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}

const AGENT_TABS: { id: AgentTarget; label: string }[] = [
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'claude', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' },
];

function inferFormatLabel(command: string): string {
  const trimmed = command.trimStart();
  if (trimmed.startsWith('{')) return 'Config: mcp_config.json';
  if (trimmed.startsWith('[')) return 'Config: config.toml';
  if (trimmed.startsWith('cursor://')) return '1-click Cursor link';
  if (trimmed.startsWith('Open ')) return 'Official marketplace';
  return 'Terminal command';
}

function getReadyConfirmation(kind: CatalogPlugin['kind']): string {
  if (kind === 'skill') {
    return 'Clean SKILL.md instruction guide. Works out of the box in Antigravity, Cursor, Claude Code, and Codex.';
  }
  if (kind === 'mcp-server') {
    return 'Standard Model Context Protocol connection. Works out of the box across all 4 coding agents.';
  }
  return 'Clean plugin setup. Ready to install with no manual tweaks required.';
}

function describeMcpTransport(transport: McpTransport): { label: string; detail: string } {
  if (transport === 'stdio') {
    return {
      label: 'Local Tool Server (stdio)',
      detail: 'Runs locally on your computer as a lightweight background command.',
    };
  }
  if (transport === 'streamable-http') {
    return {
      label: 'Remote Web Server (Streamable HTTP)',
      detail: 'Connects over HTTPS to a hosted Model Context Protocol server with no local server needed.',
    };
  }
  return {
    label: 'Older Web Server (Server-Sent Events / SSE)',
    detail: 'Connects to a remote server using the older 2024 Server-Sent Events protocol.',
  };
}

function formatTrustTier(tier: CatalogPlugin['trustTier']): { label: string; detail: string } {
  if (tier === 'official') {
    return {
      label: 'Official repository',
      detail: 'Maintained directly by Anthropic or the Model Context Protocol project.',
    };
  }
  if (tier === 'verified-vendor') {
    return {
      label: 'Verified vendor',
      detail: 'Published by the official product or platform maintainer on GitHub.',
    };
  }
  return {
    label: 'Community open-source',
    detail: 'Maintained by the open-source community. Inspect the source repo before installing.',
  };
}

function formatIssueTitle(code: string): string {
  switch (code) {
    case 'INVALID_KEBAB_NAME':
      return 'Non-standard plugin name format';
    case 'MISSING_SKILL_FRONTMATTER':
      return 'Missing SKILL.md metadata header';
    case 'LEGACY_COMMANDS_DIR':
      return 'Legacy Claude slash commands folder';
    case 'CLAUDE_HOOKS_SCHEMA':
    case 'NESTED_HOOKS_JSON':
      return 'Claude-specific hook file format';
    case 'CLAUDE_PLUGIN_ROOT_VAR':
      return 'Uses Claude-only folder variable';
    case 'CLAUDE_TOOL_MATCHERS':
      return 'Uses Claude-specific tool names in hooks';
    case 'SUBAGENTS_MANUAL_PORT':
      return 'Subagents need manual mapping';
    case 'SSE_UNSUPPORTED_IN_ANTIGRAVITY':
      return 'Older web connection (SSE) needs a bridge';
    case 'NATIVE_EQUIVALENT_EXISTS':
      return 'Official built-in version available';
    case 'UPSTREAM_PROPRIETARY_OR_OAUTH':
      return 'Requires vendor sign-in or restricted license';
    default: {
      const formatted = code.replace(/_/g, ' ').toLowerCase();
      return formatted.charAt(0).toUpperCase() + formatted.slice(1);
    }
  }
}

function formatIssueTarget(target: 'antigravity' | 'cursor' | 'codex' | 'both'): string {
  if (target === 'both') return 'Affects Antigravity & Cursor';
  if (target === 'antigravity') return 'Affects Antigravity';
  if (target === 'codex') return 'Affects Codex';
  return 'Affects Cursor';
}

function formatLongDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function PluginDetailModal({
  plugin,
  preferredAgent,
  onSelectPreferredAgent,
  onClose,
  onNotify,
}: PluginDetailModalProps) {
  const [activeAgent, setActiveAgent] = useState<AgentTarget>(preferredAgent);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!plugin) return;
    setActiveAgent(preferredAgent);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [plugin, preferredAgent, onClose]);

  if (!plugin) return null;

  async function copySnippet(id: string, value: string, toastText: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const el = document.createElement('textarea');
      el.value = value;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedId(id);
    onNotify(toastText);
    window.setTimeout(() => setCopiedId(null), 1800);
  }

  const safeRepoUrl = safeHttpUrl(plugin.repositoryUrl);
  const safeCursorUrl = safeCursorDeeplink(plugin.installCommands.cursorDeeplink);
  const isUpstreamOnly = plugin.compatibility.overallStatus === 'upstream-only';
  const activeCommand = plugin.installCommands[activeAgent];
  const activeNote =
    activeAgent === 'antigravity'
      ? plugin.installCommands.antigravityNote
      : activeAgent === 'cursor'
        ? plugin.installCommands.cursorNote
        : activeAgent === 'codex'
          ? plugin.installCommands.codexNote
          : undefined;

  // Build purely descriptive "What's Included" list (zero repeated compatibility warnings)
  const includedItems: {
    key: string;
    icon: typeof Cpu;
    label: string;
    detail: string;
  }[] = [];

  for (const transport of plugin.components.mcpTransports) {
    const info = describeMcpTransport(transport);
    includedItems.push({
      key: `mcp-${transport}`,
      icon: Cpu,
      label: info.label,
      detail: info.detail,
    });
  }

  if (plugin.components.skillsCount > 0) {
    includedItems.push({
      key: 'skills',
      icon: Layers,
      label: `${plugin.components.skillsCount} Skill Guide${plugin.components.skillsCount > 1 ? 's' : ''} (SKILL.md)`,
      detail: 'Step-by-step markdown instructions that teach your coding agent how to handle this workflow.',
    });
  }

  if (plugin.components.hasHooks) {
    includedItems.push({
      key: 'hooks',
      icon: Webhook,
      label: 'Automatic Scripts (hooks.json)',
      detail: 'Shell scripts triggered automatically when a session starts or files are edited.',
    });
  }

  if (plugin.components.subagentsCount > 0) {
    includedItems.push({
      key: 'subagents',
      icon: Bot,
      label: `${plugin.components.subagentsCount} Helper Agent${plugin.components.subagentsCount > 1 ? 's' : ''} (agents/*.md)`,
      detail: 'Focused subagent prompt definitions delegated for specialized review or analysis tasks.',
    });
  }

  if (plugin.components.commandsCount > 0) {
    includedItems.push({
      key: 'commands',
      icon: Terminal,
      label: `${plugin.components.commandsCount} Slash Command${plugin.components.commandsCount > 1 ? 's' : ''} (commands/*.md)`,
      detail: 'Reusable prompt shortcuts invoked directly from chat.',
    });
  }

  // Skip "What's Included" for simple single-file Skills where the header badge already says Skill
  const showIncludedSection =
    includedItems.length > 0 && !(plugin.kind === 'skill' && includedItems.length === 1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-plugin-title"
      onClick={onClose}
    >
      <div
        className="animate-modal-in relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111115]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 px-6 py-5 dark:border-zinc-800">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <EntryKindBadge kind={plugin.kind} />
              <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                {plugin.category}
              </span>
              <OverallStatusBadge status={plugin.compatibility.overallStatus} />
            </div>
            <h2
              id="modal-plugin-title"
              className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50"
            >
              {plugin.displayName}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="font-mono">{plugin.name}</span>
              {plugin.stars > 0 ? (
                <span
                  className="inline-flex items-center gap-1 font-medium text-zinc-600 tabular-nums dark:text-zinc-300"
                  title={`${plugin.stars.toLocaleString()} GitHub stars`}
                >
                  <Star
                    className="h-3.5 w-3.5 fill-amber-400/80 text-amber-500 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  {formatStars(plugin.stars)}
                </span>
              ) : null}
              {safeRepoUrl ? (
                <a
                  href={safeRepoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  <span>Source on GitHub ({plugin.sourceRepo})</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              ) : null}
              <button
                type="button"
                onClick={() =>
                  void copySnippet(
                    'shareLink',
                    window.location.href,
                    `Copied shareable link for ${plugin.displayName}`,
                  )
                }
                className="inline-flex items-center gap-1 font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                {copiedId === 'shareLink' ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                    <span>Link copied</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3 w-3" aria-hidden="true" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Close details modal"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Details Body — Ordered: Description -> 1. Install & Setup -> 2. Compatibility & Notes -> 3. What's Included -> 4. Source Info */}
        <div className="space-y-6 overflow-y-auto px-6 py-5">
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            {plugin.description}
          </p>

          {/* 1. Install & Setup (First — immediately actionable) */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {isUpstreamOnly ? 'How to Access' : 'Install & Setup'}
            </h3>

            {isUpstreamOnly ? (
              <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900/50 sm:flex-row sm:items-center">
                <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  This tool requires vendor sign-in or uses a restricted license ({plugin.license}),
                  so Bridgekit links directly to its official GitHub page.
                </p>
                {safeRepoUrl ? (
                  <a
                    href={safeRepoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-950"
                  >
                    <span>Open official page</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* 4-Agent Tab Selector */}
                <div
                  className="grid grid-cols-4 gap-1 rounded-xl border border-zinc-200 bg-zinc-100/90 p-1 dark:border-zinc-800 dark:bg-zinc-900"
                  role="tablist"
                  aria-label="Choose coding agent"
                >
                  {AGENT_TABS.map((tab) => {
                    const selected = activeAgent === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => {
                          setActiveAgent(tab.id);
                          onSelectPreferredAgent(tab.id);
                        }}
                        className={`min-h-[34px] truncate rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                          selected
                            ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                            : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Single Clean Code Block */}
                <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#0b0b10]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 bg-zinc-100/70 px-3 py-2 dark:border-zinc-800/80 dark:bg-zinc-900/70">
                    <span className="font-mono text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      {inferFormatLabel(activeCommand)}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {activeAgent === 'cursor' && safeCursorUrl ? (
                        <a
                          href={safeCursorUrl}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-500/25 dark:text-sky-300"
                        >
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          <span>Launch Cursor</span>
                        </a>
                      ) : null}

                      <button
                        type="button"
                        onClick={() =>
                          void copySnippet(
                            'askAgent',
                            plugin.installCommands.askAgent,
                            `Copied AI install prompt for ${plugin.name}`,
                          )
                        }
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        title="Copy a prompt telling your AI agent to install this via catalog.json"
                      >
                        {copiedId === 'askAgent' ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3 w-3 text-indigo-500 dark:text-indigo-400" aria-hidden="true" />
                            <span>Agent prompt</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void copySnippet(
                            activeAgent,
                            activeCommand,
                            `Copied ${activeAgent} install command for ${plugin.name}`,
                          )
                        }
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white transition-opacity hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-950"
                      >
                        {copiedId === activeAgent ? (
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
                  </div>

                  <pre className="max-h-48 overflow-auto whitespace-pre px-3.5 py-3 pb-4 font-mono text-[12px] leading-relaxed text-zinc-800 dark:text-zinc-200">
                    <code>{activeCommand}</code>
                  </pre>
                </div>

                {activeNote ? (
                  <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {activeNote}
                  </p>
                ) : null}
              </div>
            )}

            {/* System Requirements / Prerequisites */}
            {plugin.prerequisites.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/40">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  <Wrench className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  Requirements
                </span>
                {plugin.prerequisites.map((req) => (
                  <span
                    key={req}
                    className="rounded-md bg-white px-2 py-0.5 text-[11.5px] font-medium text-zinc-700 ring-1 ring-zinc-200 dark:bg-zinc-950 dark:text-zinc-300 dark:ring-zinc-800"
                  >
                    {req}
                  </span>
                ))}
              </div>
            ) : null}

            {/* Required Environment Variables right beside Install where users actually need them */}
            {plugin.requiredEnvVars.length > 0 ? (
              <div className="space-y-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/40">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    <KeyRound className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                    Required Environment Variables
                  </span>
                  {plugin.requiredEnvVars.map((v) => (
                    <code
                      key={v}
                      className="rounded bg-white px-2 py-0.5 font-mono text-xs text-zinc-800 ring-1 ring-zinc-200 dark:bg-zinc-950 dark:text-zinc-200 dark:ring-zinc-700"
                    >
                      {v}
                    </code>
                  ))}
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Set these API keys or connection strings in your environment before running this
                  tool.
                </p>
              </div>
            ) : null}
          </section>

          {/* 2. Compatibility & Notes (Merged cleanly — zero repetition) */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Compatibility &amp; Notes
            </h3>

            {/* Compact 3-agent status bar */}
            <div className="grid grid-cols-3 divide-x divide-zinc-200 rounded-xl border border-zinc-200 bg-zinc-50/60 px-3 py-2 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/40">
              <div className="pr-3">
                <ToolStatusPill
                  toolLabel="Antigravity"
                  status={plugin.compatibility.antigravityStatus}
                  nativeUrl={plugin.nativeStatus.antigravityUrl}
                  stacked
                />
              </div>
              <div className="px-3">
                <ToolStatusPill
                  toolLabel="Cursor"
                  status={plugin.compatibility.cursorStatus}
                  nativeUrl={plugin.nativeStatus.cursorUrl}
                  stacked
                />
              </div>
              <div className="pl-3">
                <ToolStatusPill
                  toolLabel="Codex"
                  status={plugin.compatibility.codexStatus}
                  stacked
                />
              </div>
            </div>

            {plugin.compatibility.issues.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                <span>{getReadyConfirmation(plugin.kind)}</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {plugin.compatibility.issues.map((issue, idx) => {
                  const isError = issue.severity === 'error';
                  const isWarning = issue.severity === 'warning';
                  return (
                    <div
                      key={`${issue.code}-${idx}`}
                      className={`rounded-xl border p-3.5 text-xs ${
                        isError
                          ? 'border-rose-500/30 bg-rose-500/5'
                          : isWarning
                            ? 'border-amber-500/30 bg-amber-500/5'
                            : 'border-sky-500/25 bg-sky-500/5'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                          {isError ? (
                            <XCircle className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                          ) : isWarning ? (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                          ) : (
                            <Info className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
                          )}
                          <span>{formatIssueTitle(issue.code)}</span>
                        </div>
                        <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                          {formatIssueTarget(issue.target)}
                        </span>
                      </div>
                      <p className="mt-1.5 leading-relaxed text-zinc-700 dark:text-zinc-300">
                        {issue.message}
                      </p>
                      {issue.workaround ? (
                        <div className="mt-2 rounded-lg bg-white/80 px-2.5 py-2 text-[11px] text-zinc-700 dark:bg-zinc-950/70 dark:text-zinc-300">
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            How to fix:{' '}
                          </span>
                          {issue.workaround}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Trust Tier & Security Check Summary */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/40 sm:grid-cols-2">
              <div className="flex items-start gap-2.5">
                <BadgeCheck
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    plugin.trustTier === 'official'
                      ? 'text-emerald-500'
                      : plugin.trustTier === 'verified-vendor'
                        ? 'text-sky-500'
                        : 'text-zinc-400'
                  }`}
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {formatTrustTier(plugin.trustTier).label}
                  </p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {formatTrustTier(plugin.trustTier).detail}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                {plugin.securityStatus === 'verified-clean' ? (
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                )}
                <div>
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {plugin.securityStatus === 'verified-clean'
                      ? 'No local scripts detected'
                      : plugin.securityStatus === 'review-scripts'
                        ? 'Local scripts: review before running'
                        : 'External link only'}
                  </p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {plugin.securityNotice ??
                      (plugin.securityStatus === 'external-only'
                        ? 'Not mirrored on Bridgekit; opens the official vendor repository.'
                        : 'Verified at pinned commit with no bundled shell scripts or lifecycle hooks.')}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 3. What's Included (Purely descriptive — shown only when informative) */}
          {showIncludedSection ? (
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                What&apos;s Included
              </h3>
              <div className="divide-y divide-zinc-200/80 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {includedItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.key} className="flex items-start gap-3 py-2.5 text-xs">
                      <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.label}
                        </p>
                        <p className="leading-relaxed text-zinc-600 dark:text-zinc-400">
                          {item.detail}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* 4. Source Info */}
          <section className="grid grid-cols-1 gap-3 border-t border-zinc-200 pt-4 text-xs dark:border-zinc-800 sm:grid-cols-3">
            <div>
              <p className="inline-flex items-center gap-1 font-medium text-zinc-500 dark:text-zinc-400">
                <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                License
              </p>
              <p className="mt-1 font-semibold text-zinc-900 dark:text-zinc-100">
                {plugin.license}
              </p>
            </div>

            <div>
              <p className="inline-flex items-center gap-1 font-medium text-zinc-500 dark:text-zinc-400">
                <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Verified Commit
              </p>
              <p className="mt-1 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                {plugin.pinnedCommitSha.slice(0, 10)}
              </p>
            </div>

            <div>
              <p className="inline-flex items-center gap-1 font-medium text-zinc-500 dark:text-zinc-400">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Last Checked
              </p>
              <p className="mt-1 font-semibold text-zinc-900 dark:text-zinc-100">
                {formatLongDate(plugin.lastChecked)}
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
