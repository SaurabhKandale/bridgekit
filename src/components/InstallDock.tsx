import { Check, Copy, ExternalLink, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AgentTarget, InstallCommands } from '../types/catalog.ts';
import { safeCursorDeeplink } from '../utils/security.ts';

const AGENT_TABS: { id: AgentTarget; label: string }[] = [
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'claude', label: 'Claude' },
  { id: 'codex', label: 'Codex' },
];

function inferSnippetFormat(_tab: AgentTarget, command: string): string {
  const trimmed = command.trimStart();
  if (trimmed.startsWith('{')) return 'mcp_config.json';
  if (trimmed.startsWith('[')) return 'config.toml';
  if (trimmed.startsWith('cursor://')) return '1-click Cursor';
  if (trimmed.startsWith('Open ')) return 'Marketplace';
  return 'Terminal';
}

interface InstallDockProps {
  pluginName: string;
  installCommands: InstallCommands;
  defaultTab: AgentTarget;
  onTabChange?: (tab: AgentTarget) => void;
  onNotify?: (message: string) => void;
}

export function InstallDock({
  pluginName,
  installCommands,
  defaultTab,
  onTabChange,
  onNotify,
}: InstallDockProps) {
  const [activeTab, setActiveTab] = useState<AgentTarget>(defaultTab);
  const [copiedKey, setCopiedKey] = useState<'cmd' | 'ask' | null>(null);

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  const activeCommand = installCommands[activeTab];
  const isMultiline = activeCommand.includes('\n');
  const formatLabel = inferSnippetFormat(activeTab, activeCommand);

  async function handleCopy(text: string, key: 'cmd' | 'ask') {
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
    setCopiedKey(key);
    if (onNotify) {
      if (key === 'ask') {
        onNotify(`Copied AI install prompt for ${pluginName}`);
      } else {
        onNotify(`Copied ${activeTab} install command for ${pluginName}`);
      }
    }
    window.setTimeout(() => setCopiedKey(null), 1800);
  }

  return (
    <div className="space-y-2">
      {/* Full-width 4-column tab switcher: guarantees zero clipping on desktop & mobile */}
      <div
        className="grid grid-cols-4 gap-0.5 rounded-lg border border-zinc-200 bg-zinc-100/90 p-0.5 dark:border-zinc-800 dark:bg-zinc-900"
        role="tablist"
        aria-label="Select coding agent install command"
      >
        {AGENT_TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setActiveTab(tab.id);
                onTabChange?.(tab.id);
              }}
              className={`min-h-[32px] truncate rounded-md px-1.5 py-1 text-center text-[11px] font-medium transition-all ${
                isSelected
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Dedicated header + clean scrollable code body (keeps multi-line JSON readable with zero scrollbar overlap) */}
      <div className="overflow-hidden rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-zinc-800 dark:bg-[#0b0b10]">
        <div className="flex items-center justify-between gap-2 border-b border-zinc-200/80 bg-zinc-100/70 px-2.5 py-1.5 dark:border-zinc-800/80 dark:bg-zinc-900/70">
          <span className="truncate font-mono text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400">
            {formatLabel}
          </span>

          <div className="flex shrink-0 items-center gap-1">
            {activeTab === 'cursor' && safeCursorDeeplink(installCommands.cursorDeeplink) ? (
              <a
                href={safeCursorDeeplink(installCommands.cursorDeeplink)}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-700 transition-colors hover:bg-sky-500/25 dark:text-sky-300"
                title="Open 1-click Cursor MCP deeplink"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                <span>Open</span>
              </a>
            ) : null}

            <button
              type="button"
              onClick={() => void handleCopy(installCommands.askAgent, 'ask')}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              title="Copy a prompt telling your AI coding agent to fetch and install this via catalog.json"
            >
              {copiedKey === 'ask' ? (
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
              onClick={() => void handleCopy(activeCommand, 'cmd')}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-white transition-opacity hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-950"
              aria-label={`Copy ${activeTab} install command`}
            >
              {copiedKey === 'cmd' ? (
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

        <pre
          className={`overflow-x-auto whitespace-pre px-3 font-mono text-[11.5px] leading-relaxed text-zinc-800 dark:text-zinc-200 ${
            isMultiline ? 'max-h-40 overflow-y-auto py-2.5 pb-4' : 'py-2.5 pb-3'
          }`}
        >
          <code>{activeCommand}</code>
        </pre>
      </div>
    </div>
  );
}
