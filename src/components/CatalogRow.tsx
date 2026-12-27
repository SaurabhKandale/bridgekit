import { AlertTriangle, BadgeCheck, ChevronRight, ExternalLink, ShieldAlert, Star } from 'lucide-react';
import type { AgentTarget, CatalogPlugin, ToolCompatibilityStatus } from '../types/catalog.ts';
import { safeHttpUrl } from '../utils/security.ts';
import { InstallDock } from './InstallDock.tsx';
import { formatStars } from './PluginCard.tsx';

const DOT_STYLES: Record<ToolCompatibilityStatus, { dot: string; label: string; text: string }> = {
  ready: { dot: 'bg-emerald-500', label: 'Ready', text: 'text-emerald-700 dark:text-emerald-400' },
  partial: { dot: 'bg-amber-500', label: 'Needs tweaks', text: 'text-amber-700 dark:text-amber-400' },
  incompatible: { dot: 'bg-rose-500', label: 'Needs bridge', text: 'text-rose-700 dark:text-rose-400' },
  'upstream-only': { dot: 'bg-zinc-400', label: 'External link', text: 'text-zinc-500 dark:text-zinc-400' },
  native: { dot: 'bg-sky-500', label: 'Built-in', text: 'text-sky-700 dark:text-sky-400' },
};

interface CatalogRowProps {
  plugin: CatalogPlugin;
  defaultAgentTab: AgentTarget;
  onSelectAgentTab?: (tab: AgentTarget) => void;
  onInspect: (plugin: CatalogPlugin) => void;
  onNotify: (message: string) => void;
}

export function CatalogRow({
  plugin,
  defaultAgentTab,
  onSelectAgentTab,
  onInspect,
  onNotify,
}: CatalogRowProps) {
  const isUpstreamOnly = plugin.compatibility.overallStatus === 'upstream-only';
  const issueCount = plugin.compatibility.issues.length;

  const agy = DOT_STYLES[plugin.compatibility.antigravityStatus];
  const cur = DOT_STYLES[plugin.compatibility.cursorStatus];
  const cdx = DOT_STYLES[plugin.compatibility.codexStatus];

  return (
    <article className="group grid grid-cols-1 gap-5 p-5 transition-colors hover:bg-zinc-50/70 dark:hover:bg-zinc-900/35 xl:grid-cols-[minmax(0,1fr)_440px] xl:items-stretch xl:gap-7">
      {/* Left: Title, description, metadata, 3-agent status & details link */}
      <div className="flex min-w-0 flex-col justify-between gap-3.5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15.5px] font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              <button
                type="button"
                onClick={() => onInspect(plugin)}
                className="text-left transition-colors hover:text-indigo-600 dark:hover:text-indigo-400"
              >
                {plugin.displayName}
              </button>
            </h3>

            {plugin.trustTier === 'official' ? (
              <span
                className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400"
                title="Official Anthropic or Model Context Protocol repository"
              >
                <BadgeCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Official</span>
              </span>
            ) : null}

            {plugin.kind === 'mcp-server' && plugin.components.mcpTransports[0] ? (
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-medium ${
                  plugin.components.mcpTransports[0] === 'sse'
                    ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                }`}
                title={
                  plugin.components.mcpTransports[0] === 'stdio'
                    ? 'Runs locally on your computer (stdio)'
                    : plugin.components.mcpTransports[0] === 'streamable-http'
                      ? 'Connects to a remote web server (Streamable HTTP)'
                      : 'Uses older Server-Sent Events (SSE) — works directly in Cursor or via a bridge elsewhere'
                }
              >
                {plugin.components.mcpTransports[0] === 'streamable-http'
                  ? 'Remote'
                  : plugin.components.mcpTransports[0] === 'stdio'
                    ? 'Local'
                    : 'Older SSE'}
              </span>
            ) : null}

            {plugin.securityNotice ? (
              <button
                type="button"
                onClick={() => onInspect(plugin)}
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-400"
                title={plugin.securityNotice}
              >
                <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Local scripts</span>
              </button>
            ) : null}
          </div>

          <p className="line-clamp-2 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400">
            {plugin.description}
          </p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-500">
            <span className="truncate font-mono">{plugin.sourceRepo}</span>
            {plugin.stars > 0 ? (
              <span className="inline-flex items-center gap-1 font-medium text-zinc-600 tabular-nums dark:text-zinc-400">
                <Star
                  className="h-3 w-3 fill-amber-400/80 text-amber-500 dark:text-amber-400"
                  aria-hidden="true"
                />
                {formatStars(plugin.stars)}
              </span>
            ) : null}
            <span>{plugin.license}</span>
          </div>
        </div>

        {/* Bottom inline compatibility + notes + Details */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-800/70">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <span className="text-zinc-500 dark:text-zinc-400">Antigravity</span>
              <span className={`inline-flex items-center gap-1 font-medium ${agy.text}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${agy.dot}`} aria-hidden="true" />
                {agy.label}
              </span>
            </span>

            <span className="inline-flex items-center gap-1.5">
              <span className="text-zinc-500 dark:text-zinc-400">Cursor</span>
              <span className={`inline-flex items-center gap-1 font-medium ${cur.text}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${cur.dot}`} aria-hidden="true" />
                {cur.label}
              </span>
            </span>

            <span className="inline-flex items-center gap-1.5">
              <span className="text-zinc-500 dark:text-zinc-400">Codex</span>
              <span className={`inline-flex items-center gap-1 font-medium ${cdx.text}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${cdx.dot}`} aria-hidden="true" />
                {cdx.label}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {issueCount > 0 ? (
              <button
                type="button"
                onClick={() => onInspect(plugin)}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-amber-700 hover:underline dark:text-amber-400"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {issueCount} {issueCount === 1 ? 'note' : 'notes'}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => onInspect(plugin)}
              className="inline-flex items-center gap-0.5 font-medium text-zinc-700 transition-colors hover:text-indigo-600 dark:text-zinc-300 dark:hover:text-indigo-400"
            >
              <span>Details</span>
              <ChevronRight
                className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </div>

      {/* Right: Always-open 4-agent InstallDock (highlighted by default) */}
      <div className="min-w-0">
        {isUpstreamOnly ? (
          <div className="flex min-h-[112px] flex-col justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              External link only ({plugin.license}). Requires vendor sign-in or a restricted
              license, so Bridgekit links directly to the official page.
            </p>
            <div className="flex justify-end">
              {safeHttpUrl(plugin.repositoryUrl) ? (
                <a
                  href={safeHttpUrl(plugin.repositoryUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-950"
                >
                  <span>Open official page</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              ) : null}
            </div>
          </div>
        ) : (
          <InstallDock
            pluginName={plugin.name}
            installCommands={plugin.installCommands}
            defaultTab={defaultAgentTab}
            onTabChange={onSelectAgentTab}
            onNotify={onNotify}
          />
        )}
      </div>
    </article>
  );
}
