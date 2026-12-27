import {
  Check,
  Copy,
  KeyRound,
  Layers,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { EntryKindBadge } from '../components/StatusBadges.tsx';
import type { AgentTarget, CatalogPlugin } from '../types/catalog.ts';
import { isSafeKey } from '../utils/security.ts';

interface StacksPageProps {
  allEntries: CatalogPlugin[];
  preferredAgent: AgentTarget;
  onSelectPreferredAgent: (agent: AgentTarget) => void;
  onInspect: (plugin: CatalogPlugin) => void;
  onNotify: (message: string) => void;
}

interface StackDefinition {
  id: string;
  title: string;
  audience: string;
  summary: string;
  toolIds: string[];
}

const STACK_DEFINITIONS: StackDefinition[] = [
  {
    id: 'student-starter',
    title: 'CS Student & First-Time Setup',
    audience: 'Students & Beginners',
    summary:
      'Safe, zero-API-key essentials for coursework, reading up-to-date framework docs, and navigating Git repos cleanly.',
    toolIds: ['context7-mcp', 'filesystem-mcp', 'sequential-thinking-mcp', 'git-mcp-server'],
  },
  {
    id: 'fullstack-web',
    title: 'Full-Stack Web Developer',
    audience: 'Frontend + Backend',
    summary:
      'Live docs, browser E2E testing, Postgres queries, React best practices, and UI/UX design guidance in one setup.',
    toolIds: [
      'context7-mcp',
      'playwright-mcp',
      'postgres-mcp-server',
      'ui-ux-pro-max',
      'react-best-practices',
    ],
  },
  {
    id: 'backend-data',
    title: 'Backend, SQL & Security',
    audience: 'API & Data Engineers',
    summary:
      'Inspect Postgres and SQLite schemas safely, design clean indexes, and catch OWASP security issues before shipping.',
    toolIds: [
      'postgres-mcp-server',
      'sqlite-mcp-server',
      'postgres-schema-design',
      'owasp-code-audit',
    ],
  },
  {
    id: 'qa-review',
    title: 'Code Review, Testing & QA',
    audience: 'Teams & Maintainers',
    summary:
      'Automated pull-request reviews, Playwright end-to-end tests, and commit/PR workflow helpers.',
    toolIds: ['pr-review-toolkit', 'playwright-mcp', 'commit-commands', 'hookify'],
  },
];

const AGENT_TABS: { id: AgentTarget; label: string }[] = [
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'claude', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' },
];

function buildCombinedSetup(
  tools: CatalogPlugin[],
  agent: AgentTarget,
): { mergedMcpJson: string | null; cliCommands: string | null; agentPrompt: string } {
  const mergedServers: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  const cliLines: string[] = [];

  for (const tool of tools) {
    const raw = tool.installCommands[agent].trim();
    if (raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw) as { mcpServers?: Record<string, unknown> };
        if (parsed.mcpServers && typeof parsed.mcpServers === 'object') {
          for (const [key, val] of Object.entries(parsed.mcpServers)) {
            if (isSafeKey(key)) {
              mergedServers[key] = val;
            }
          }
          continue;
        }
      } catch {
        // Fall through to CLI block
      }
    }
    cliLines.push(`# ${tool.displayName}\n${raw}`);
  }

  const mergedMcpJson =
    Object.keys(mergedServers).length > 0
      ? JSON.stringify({ mcpServers: mergedServers }, null, 2)
      : null;

  const cliCommands = cliLines.length > 0 ? cliLines.join('\n\n') : null;

  const names = tools.map((t) => t.name).join(', ');
  const catalogUrl =
    typeof window !== 'undefined'
      ? new URL('./catalog.json', window.location.href).href
      : './catalog.json';

  const agentPrompt = `Open ${catalogUrl} and install these tools for ${agent}: ${names}. Check their prerequisites and compatibility notes first, then guide me through any required environment variables.`;

  return { mergedMcpJson, cliCommands, agentPrompt };
}

export function StacksPage({
  allEntries,
  preferredAgent,
  onSelectPreferredAgent,
  onInspect,
  onNotify,
}: StacksPageProps) {
  const byId = useMemo(() => new Map(allEntries.map((p) => [p.id, p])), [allEntries]);

  const resolvedStacks = useMemo(() => {
    return STACK_DEFINITIONS.map((def) => {
      const tools = def.toolIds
        .map((id) => byId.get(id))
        .filter((item): item is CatalogPlugin => Boolean(item));
      return { ...def, tools };
    }).filter((s) => s.tools.length > 0);
  }, [byId]);

  const [selectedStackId, setSelectedStackId] = useState<string>(
    resolvedStacks[0]?.id ?? 'student-starter',
  );
  const [deselectedMap, setDeselectedMap] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeStack =
    resolvedStacks.find((s) => s.id === selectedStackId) ?? resolvedStacks[0];

  const activeTools = useMemo(() => {
    if (!activeStack) return [];
    return activeStack.tools.filter((t) => !deselectedMap[`${activeStack.id}:${t.id}`]);
  }, [activeStack, deselectedMap]);

  const combined = useMemo(
    () => buildCombinedSetup(activeTools, preferredAgent),
    [activeTools, preferredAgent],
  );

  const combinedPrereqs = useMemo(() => {
    const set = new Set<string>();
    for (const t of activeTools) {
      for (const req of t.prerequisites) set.add(req);
    }
    return Array.from(set);
  }, [activeTools]);

  const combinedEnvVars = useMemo(() => {
    const set = new Set<string>();
    for (const t of activeTools) {
      for (const env of t.requiredEnvVars) set.add(env);
    }
    return Array.from(set);
  }, [activeTools]);

  function toggleTool(stackId: string, toolId: string) {
    const key = `${stackId}:${toolId}`;
    setDeselectedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleCopy(key: string, text: string, toastMsg: string) {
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
    onNotify(toastMsg);
    window.setTimeout(() => setCopiedKey(null), 1800);
  }

  return (
    <div className="min-h-[calc(100dvh-120px)]">
      {/* Header Band */}
      <section className="border-b border-zinc-200/80 bg-zinc-50/70 py-8 dark:border-zinc-800/80 dark:bg-[#0d0d12] sm:py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl space-y-2.5">
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Curated Bundles
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-4xl">
                1-Click Starter Stacks
              </h1>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Not sure which of the 100 tools to install first? Pick a stack below, customize the
                tools you want, and copy one combined setup for your coding agent.
              </p>
            </div>

            {/* Global Agent Picker */}
            <div className="space-y-1.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Your coding agent
              </span>
              <div
                className="inline-flex rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900"
                role="tablist"
                aria-label="Choose coding agent for stack setup"
              >
                {AGENT_TABS.map((tab) => {
                  const selected = preferredAgent === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => onSelectPreferredAgent(tab.id)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                        selected
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                          : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content: Left Stack Rail + Right Builder */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Stack Selector Cards */}
          <div className="space-y-2.5 lg:col-span-4">
            <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Choose a stack
            </p>
            {resolvedStacks.map((stack) => {
              const active = activeStack?.id === stack.id;
              return (
                <button
                  key={stack.id}
                  type="button"
                  onClick={() => setSelectedStackId(stack.id)}
                  className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                    active
                      ? 'border-zinc-900 bg-zinc-900 text-white shadow-sm dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                      : 'border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#111116] dark:text-zinc-100 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-medium ${
                        active
                          ? 'text-zinc-300 dark:text-zinc-600'
                          : 'text-indigo-600 dark:text-indigo-400'
                      }`}
                    >
                      {stack.audience}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
                        active
                          ? 'bg-white/15 text-white dark:bg-zinc-900/15 dark:text-zinc-950'
                          : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                      }`}
                    >
                      {stack.tools.length} tools
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold">{stack.title}</p>
                  <p
                    className={`mt-1 text-xs leading-relaxed ${
                      active
                        ? 'text-zinc-300 dark:text-zinc-700'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {stack.summary}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right: Interactive Checklist + Merged Output */}
          {activeStack ? (
            <div className="space-y-6 lg:col-span-8">
              {/* Included Tools Checklist */}
              <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111116]">
                <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50/70 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/50">
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                      {activeStack.title}
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {activeTools.length} of {activeStack.tools.length} tools selected
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={activeTools.length === 0}
                    onClick={() =>
                      void handleCopy(
                        'agentPrompt',
                        combined.agentPrompt,
                        `Copied AI install prompt for ${activeStack.title}`,
                      )
                    }
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {copiedKey === 'agentPrompt' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                        <span>Prompt Copied</span>
                      </>
                    ) : (
                      <>
                        <Sparkles
                          className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400"
                          aria-hidden="true"
                        />
                        <span>Copy Agent Prompt</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {activeStack.tools.map((tool) => {
                    const checked = !deselectedMap[`${activeStack.id}:${tool.id}`];
                    return (
                      <div
                        key={tool.id}
                        className="flex items-start justify-between gap-4 px-4 py-3.5"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTool(activeStack.id, tool.id)}
                            className="mt-1 h-4 w-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-900"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm font-semibold ${
                                  checked
                                    ? 'text-zinc-950 dark:text-zinc-50'
                                    : 'text-zinc-400 line-through dark:text-zinc-500'
                                }`}
                              >
                                {tool.displayName}
                              </span>
                              <EntryKindBadge kind={tool.kind} />
                            </div>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                              {tool.description}
                            </p>
                          </div>
                        </label>

                        <button
                          type="button"
                          onClick={() => onInspect(tool)}
                          className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-500/10 dark:text-indigo-400"
                        >
                          Details
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Combined Requirements & Env Vars */}
              {combinedPrereqs.length > 0 || combinedEnvVars.length > 0 ? (
                <div className="flex flex-wrap gap-3">
                  {combinedPrereqs.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900/40">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        <Wrench className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                        Requirements:
                      </span>
                      {combinedPrereqs.map((req) => (
                        <span
                          key={req}
                          className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 ring-1 ring-zinc-200 dark:bg-zinc-950 dark:text-zinc-300 dark:ring-zinc-800"
                        >
                          {req}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {combinedEnvVars.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900/40">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        <KeyRound className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                        Env Vars:
                      </span>
                      {combinedEnvVars.map((env) => (
                        <code
                          key={env}
                          className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-zinc-800 ring-1 ring-zinc-200 dark:bg-zinc-950 dark:text-zinc-200 dark:ring-zinc-700"
                        >
                          {env}
                        </code>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Combined Output Blocks */}
              {activeTools.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                  Select at least one tool above to generate your combined setup.
                </div>
              ) : (
                <div className="space-y-4">
                  {combined.mergedMcpJson ? (
                    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#0b0b10]">
                      <div className="flex items-center justify-between border-b border-zinc-200/80 bg-zinc-100/70 px-3.5 py-2 dark:border-zinc-800/80 dark:bg-zinc-900/70">
                        <span className="font-mono text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                          {preferredAgent === 'cursor'
                            ? 'Merged .cursor/mcp.json'
                            : 'Merged mcp_config.json'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              'mcpJson',
                              combined.mergedMcpJson!,
                              'Copied merged MCP JSON config',
                            )
                          }
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-950"
                        >
                          {copiedKey === 'mcpJson' ? (
                            <>
                              <Check
                                className="h-3 w-3 text-emerald-400 dark:text-emerald-600"
                                aria-hidden="true"
                              />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>Copy JSON</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="max-h-72 overflow-auto whitespace-pre px-4 py-3.5 pb-4 font-mono text-[12px] leading-relaxed text-zinc-800 dark:text-zinc-200">
                        <code>{combined.mergedMcpJson}</code>
                      </pre>
                    </div>
                  ) : null}

                  {combined.cliCommands ? (
                    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#0b0b10]">
                      <div className="flex items-center justify-between border-b border-zinc-200/80 bg-zinc-100/70 px-3.5 py-2 dark:border-zinc-800/80 dark:bg-zinc-900/70">
                        <span className="font-mono text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                          {preferredAgent === 'codex'
                            ? 'Setup commands & config.toml'
                            : 'Terminal setup commands'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              'cli',
                              combined.cliCommands!,
                              `Copied ${preferredAgent} stack commands`,
                            )
                          }
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-950"
                        >
                          {copiedKey === 'cli' ? (
                            <>
                              <Check
                                className="h-3 w-3 text-emerald-400 dark:text-emerald-600"
                                aria-hidden="true"
                              />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>Copy Commands</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="max-h-72 overflow-auto whitespace-pre px-4 py-3.5 pb-4 font-mono text-[12px] leading-relaxed text-zinc-800 dark:text-zinc-200">
                        <code>{combined.cliCommands}</code>
                      </pre>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
