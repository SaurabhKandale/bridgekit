import { AlertTriangle, BadgeCheck, ChevronRight, ExternalLink, ShieldAlert, Star } from 'lucide-react';
import type { AgentTarget, CatalogPlugin } from '../types/catalog.ts';
import { safeHttpUrl } from '../utils/security.ts';
import { InstallDock } from './InstallDock.tsx';
import { EntryKindBadge, ToolStatusPill } from './StatusBadges.tsx';

export function formatStars(stars: number): string {
  if (stars >= 1000) {
    const k = stars / 1000;
    return `${k >= 100 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(stars);
}

interface PluginCardProps {
  plugin: CatalogPlugin;
  defaultAgentTab: AgentTarget;
  onSelectAgentTab?: (tab: AgentTarget) => void;
  showKindBadge?: boolean;
  onInspect: (plugin: CatalogPlugin) => void;
  onNotify: (message: string) => void;
}

export function PluginCard({
  plugin,
  defaultAgentTab,
  onSelectAgentTab,
  showKindBadge = false,
  onInspect,
  onNotify,
}: PluginCardProps) {
  const issueCount = plugin.compatibility.issues.length;
  const isUpstreamOnly = plugin.compatibility.overallStatus === 'upstream-only';

  return (
    <article className="animate-card-in card-3d group flex h-full flex-col justify-between rounded-2xl border border-zinc-200/90 p-5 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700">
      <div className="space-y-3.5">
        {/* Top metadata row: Category (+ optional kind badge) + Star count / Local scripts */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {showKindBadge ? <EntryKindBadge kind={plugin.kind} /> : null}
            {plugin.trustTier === 'official' ? (
              <span
                className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400"
                title="Official Anthropic or Model Context Protocol repository"
              >
                <BadgeCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Official</span>
              </span>
            ) : null}
            <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800/90 dark:text-zinc-300">
              {plugin.category}
            </span>
            {plugin.kind === 'mcp-server' && plugin.components.mcpTransports[0] ? (
              <span
                className={`rounded-md px-2 py-0.5 text-[10.5px] font-medium ${
                  plugin.components.mcpTransports[0] === 'sse'
                    ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800/70 dark:text-zinc-400'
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
          </div>

          <div className="flex items-center gap-2">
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
            {plugin.stars > 0 ? (
              <span
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 tabular-nums dark:text-zinc-400"
                title={`${plugin.stars.toLocaleString()} GitHub stars on ${plugin.sourceRepo}`}
              >
                <Star className="h-3 w-3 fill-amber-400/80 text-amber-500 dark:fill-amber-400/70 dark:text-amber-400" aria-hidden="true" />
                <span>{formatStars(plugin.stars)}</span>
              </span>
            ) : null}
          </div>
        </div>

        {/* Title, source org & 2-line description */}
        <div>
          <h3 className="text-[15.5px] font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            <button
              type="button"
              onClick={() => onInspect(plugin)}
              className="text-left transition-colors hover:text-indigo-600 dark:hover:text-indigo-400"
            >
              {plugin.displayName}
            </button>
          </h3>
          <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
            {plugin.sourceRepo}
          </p>
          <p className="mt-2 line-clamp-2 text-[13.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">
            {plugin.description}
          </p>
        </div>

        {/* Separated 3-column Antigravity | Cursor | Codex compatibility strip */}
        <div className="grid grid-cols-3 divide-x divide-zinc-200 border-y border-zinc-100 py-2 dark:divide-zinc-800 dark:border-zinc-800/80">
          <div className="pr-2.5">
            <ToolStatusPill
              toolLabel="Antigravity"
              status={plugin.compatibility.antigravityStatus}
              nativeUrl={plugin.nativeStatus.antigravityUrl}
              stacked
            />
          </div>
          <div className="px-2.5">
            <ToolStatusPill
              toolLabel="Cursor"
              status={plugin.compatibility.cursorStatus}
              nativeUrl={plugin.nativeStatus.cursorUrl}
              stacked
            />
          </div>
          <div className="pl-2.5">
            <ToolStatusPill
              toolLabel="Codex"
              status={plugin.compatibility.codexStatus}
              stacked
            />
          </div>
        </div>
      </div>

      {/* Install block (or equal-height Upstream card) + Footer */}
      <div className="mt-4 flex flex-col justify-end space-y-3">
        {isUpstreamOnly ? (
          <div className="flex min-h-[106px] flex-col justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              External link only ({plugin.license}). Requires vendor sign-in or a restricted
              license, so Bridgekit links directly to the official page.
            </p>
            <div className="flex items-center justify-end">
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

        <div className="flex items-center justify-between pt-0.5 text-xs">
          {issueCount > 0 ? (
            <button
              type="button"
              onClick={() => onInspect(plugin)}
              className="inline-flex min-h-[34px] items-center gap-1 text-[11.5px] font-medium text-amber-700 hover:underline dark:text-amber-400"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{`${issueCount} compatibility ${issueCount === 1 ? 'note' : 'notes'}`}</span>
            </button>
          ) : (
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              {plugin.license}
            </span>
          )}

          <button
            type="button"
            onClick={() => onInspect(plugin)}
            className="inline-flex min-h-[34px] items-center gap-0.5 rounded-md px-1.5 font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-indigo-600 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-indigo-400"
          >
            <span>Details</span>
            <ChevronRight
              className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </article>
  );
}
