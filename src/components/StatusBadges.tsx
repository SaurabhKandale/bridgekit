import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Layers,
  Link2,
  Plug,
  Terminal,
  Webhook,
} from 'lucide-react';
import type {
  EntryKind,
  McpTransport,
  OverallStatus,
  PluginComponents,
  ToolCompatibilityStatus,
} from '../types/catalog.ts';
import { safeHttpUrl } from '../utils/security.ts';

export function EntryKindBadge({ kind }: { kind: EntryKind }) {
  if (kind === 'skill') {
    return (
      <span className="inline-flex items-center rounded-md bg-violet-500/10 px-2 py-0.5 text-[11px] font-medium text-violet-700 dark:text-violet-300">
        Skill
      </span>
    );
  }
  if (kind === 'mcp-server') {
    return (
      <span className="inline-flex items-center rounded-md bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
        MCP Server
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
      Plugin
    </span>
  );
}

interface ToolPillProps {
  toolLabel: 'Antigravity' | 'Cursor' | 'Codex';
  status: ToolCompatibilityStatus;
  nativeUrl?: string;
  stacked?: boolean;
}

const TOOL_STATUS_STYLES: Record<
  ToolCompatibilityStatus,
  { label: string; textClass: string; dot: string }
> = {
  ready: {
    label: 'Ready',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    dot: 'bg-emerald-500',
  },
  partial: {
    label: 'Needs tweaks',
    textClass: 'text-amber-700 dark:text-amber-400',
    dot: 'bg-amber-500',
  },
  incompatible: {
    label: 'Needs bridge',
    textClass: 'text-rose-700 dark:text-rose-400',
    dot: 'bg-rose-500',
  },
  'upstream-only': {
    label: 'External link',
    textClass: 'text-zinc-600 dark:text-zinc-400',
    dot: 'bg-zinc-400',
  },
  native: {
    label: 'Built-in',
    textClass: 'text-sky-700 dark:text-sky-400',
    dot: 'bg-sky-500',
  },
};

export function ToolStatusPill({
  toolLabel,
  status,
  nativeUrl,
  stacked = false,
}: ToolPillProps) {
  const cfg = TOOL_STATUS_STYLES[status];

  const inner = stacked ? (
    <span className="flex w-full flex-col gap-0.5 py-0.5 text-xs">
      <span className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">{toolLabel}</span>
      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium ${cfg.textClass}`}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${cfg.dot}`} aria-hidden="true" />
        <span>{cfg.label}</span>
        {status === 'native' && nativeUrl ? (
          <ExternalLink className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
        ) : null}
      </span>
    </span>
  ) : (
    <span className="inline-flex w-full items-center justify-between gap-2 py-1 text-xs">
      <span className="whitespace-nowrap text-zinc-500 dark:text-zinc-400">{toolLabel}</span>
      <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-medium ${cfg.textClass}`}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${cfg.dot}`} aria-hidden="true" />
        <span>{cfg.label}</span>
        {status === 'native' && nativeUrl ? (
          <ExternalLink className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
        ) : null}
      </span>
    </span>
  );

  const safeNativeUrl = safeHttpUrl(nativeUrl);
  if (status === 'native' && safeNativeUrl) {
    return (
      <a
        href={safeNativeUrl}
        target="_blank"
        rel="noreferrer"
        className="block rounded transition-opacity hover:opacity-80"
        title={`Open official ${toolLabel} listing`}
      >
        {inner}
      </a>
    );
  }

  return inner;
}

export function OverallStatusBadge({ status }: { status: OverallStatus }) {
  switch (status) {
    case 'ready':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          Ready
        </span>
      );
    case 'partial':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          Needs tweaks
        </span>
      );
    case 'sse-cursor-only':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-400">
          <Plug className="h-3 w-3" aria-hidden="true" />
          Needs bridge
        </span>
      );
    case 'upstream-only':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-zinc-500/10 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
          <Link2 className="h-3 w-3" aria-hidden="true" />
          External link
        </span>
      );
    case 'native-exists':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-400">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          Official version
        </span>
      );
  }
}

function mcpBadgeLabel(transport: McpTransport): string {
  if (transport === 'stdio') return 'MCP: stdio';
  if (transport === 'streamable-http') return 'MCP: Streamable HTTP';
  return 'MCP: SSE';
}

export function ComponentBadges({ components }: { components: PluginComponents }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {components.mcpTransports.map((transport) => (
        <span
          key={transport}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] ${
            transport === 'sse'
              ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300'
          }`}
        >
          <Cpu className="h-3 w-3 opacity-70" aria-hidden="true" />
          {mcpBadgeLabel(transport)}
        </span>
      ))}
      {components.skillsCount > 0 ? (
        <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300">
          <Layers className="h-3 w-3 opacity-70" aria-hidden="true" />
          Skills{components.skillsCount > 1 ? ` (${components.skillsCount})` : ''}
        </span>
      ) : null}
      {components.commandsCount > 0 ? (
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-300">
          <Terminal className="h-3 w-3 opacity-70" aria-hidden="true" />
          Commands ({components.commandsCount})
        </span>
      ) : null}
      {components.subagentsCount > 0 ? (
        <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/10 px-2 py-0.5 text-[11px] text-violet-700 dark:text-violet-300">
          <Bot className="h-3 w-3 opacity-70" aria-hidden="true" />
          Subagents ({components.subagentsCount})
        </span>
      ) : null}
      {components.hasHooks ? (
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
          <Webhook className="h-3 w-3" aria-hidden="true" />
          Hooks
        </span>
      ) : null}
    </div>
  );
}
