import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCode2,
  Github,
  Info,
  KeyRound,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AgentTarget } from '../types/catalog.ts';
import {
  analyzeAndConvertConfig,
  type ConfigAnalysisResult,
  parseGithubRepoInput,
} from '../utils/configConverter.ts';
import {
  isRawGithubUrl,
  safeCursorDeeplink,
  safeHttpUrl,
  sanitizeIdentifier,
  shellQuote,
} from '../utils/security.ts';

interface ConverterPageProps {
  preferredAgent: AgentTarget;
  onSelectPreferredAgent: (agent: AgentTarget) => void;
  onNotify: (message: string) => void;
}

const AGENT_TABS: { id: AgentTarget; label: string; shortLabel: string }[] = [
  { id: 'antigravity', label: 'Antigravity', shortLabel: 'Antigravity' },
  { id: 'cursor', label: 'Cursor', shortLabel: 'Cursor' },
  { id: 'claude', label: 'Claude Code', shortLabel: 'Claude' },
  { id: 'codex', label: 'Codex', shortLabel: 'Codex' },
];

const SAMPLES: { id: string; label: string; json: string }[] = [
  {
    id: 'sse',
    label: 'Older SSE MCP',
    json: JSON.stringify(
      {
        mcpServers: {
          datadog: {
            type: 'sse',
            url: 'https://mcp.datadoghq.example/v1/sse',
          },
        },
      },
      null,
      2,
    ),
  },
  {
    id: 'hooks',
    label: 'Claude hooks.json',
    json: JSON.stringify(
      {
        hooks: {
          PostToolUse: [
            {
              matcher: 'Edit|Write|Bash',
              command: '${CLAUDE_PLUGIN_ROOT}/scripts/lint.sh',
            },
          ],
        },
      },
      null,
      2,
    ),
  },
  {
    id: 'stdio',
    label: 'Postgres MCP (stdio)',
    json: JSON.stringify(
      {
        mcpServers: {
          postgres: {
            command: 'npx',
            args: ['-y', '@modelcontextprotocol/server-postgres', '${POSTGRES_URL}'],
            env: {
              POSTGRES_URL: '${POSTGRES_URL}',
            },
          },
        },
      },
      null,
      2,
    ),
  },
];

interface RepoInspectionResult {
  owner: string;
  repo: string;
  repoUrl: string;
  stars: number;
  license: string;
  description: string;
  detectedKind: 'plugin' | 'skill' | 'mcp-server' | 'unknown';
  hasSkillMd: boolean;
  hasMcpJson: boolean;
  hasHooksJson: boolean;
  hasScripts: boolean;
  commands: Record<AgentTarget, string>;
  notes: { severity: 'info' | 'warning'; title: string; detail: string }[];
  embeddedConfigAnalysis?: ConfigAnalysisResult;
}

interface GithubContentEntry {
  name: string;
  type: 'file' | 'dir';
  download_url?: string | null;
}

export function ConverterPage({
  preferredAgent,
  onSelectPreferredAgent,
  onNotify,
}: ConverterPageProps) {
  const [mode, setMode] = useState<'config' | 'repo'>('config');
  const [configInput, setConfigInput] = useState<string>(SAMPLES[0]!.json);
  const [repoInput, setRepoInput] = useState('https://github.com/anthropics/skills');
  const [repoLoading, setRepoLoading] = useState(false);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [repoResult, setRepoResult] = useState<RepoInspectionResult | null>(null);
  const [copied, setCopied] = useState(false);

  const analysis = useMemo(() => analyzeAndConvertConfig(configInput), [configInput]);

  async function copyText(text: string, label: string) {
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
    setCopied(true);
    onNotify(label);
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function handleInspectRepo(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseGithubRepoInput(repoInput);
    if (!parsed) {
      setRepoError('Enter a valid GitHub URL like https://github.com/owner/repo or owner/repo.');
      return;
    }

    setRepoLoading(true);
    setRepoError(null);
    setRepoResult(null);

    try {
      const [metaRes, contentsRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`),
        fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/contents`),
      ]);

      if (!metaRes.ok) {
        if (metaRes.status === 404) {
          throw new Error('Repository not found or private.');
        }
        if (metaRes.status === 403) {
          throw new Error(
            'GitHub public API rate limit reached for this browser. Try pasting its .mcp.json or hooks.json directly in the "Paste Config JSON" tab.',
          );
        }
        throw new Error(`GitHub API error (HTTP ${metaRes.status}).`);
      }

      const meta = (await metaRes.json()) as {
        html_url: string;
        stargazers_count?: number;
        description?: string;
        license?: { spdx_id?: string } | null;
      };

      const contents = contentsRes.ok
        ? ((await contentsRes.json()) as GithubContentEntry[])
        : [];
      const names = new Set(contents.map((c) => c.name.toLowerCase()));

      const hasPluginManifest = names.has('.claude-plugin');
      const hasSkillMd = names.has('skill.md') || names.has('skills');
      const hasMcpJson = names.has('.mcp.json') || names.has('mcp.json');
      const hasHooksJson = names.has('hooks') || names.has('hooks.json');
      const hasScripts = names.has('scripts') || contents.some((c) => c.name.endsWith('.sh'));

      let detectedKind: RepoInspectionResult['detectedKind'] = 'unknown';
      if (hasPluginManifest || (hasSkillMd && hasMcpJson)) detectedKind = 'plugin';
      else if (hasMcpJson) detectedKind = 'mcp-server';
      else if (hasSkillMd) detectedKind = 'skill';

      // If .mcp.json exists at root, fetch and analyze it automatically (only from raw.githubusercontent.com)
      let embeddedConfigAnalysis: ConfigAnalysisResult | undefined;
      const mcpEntry = contents.find(
        (c) =>
          (c.name === '.mcp.json' || c.name === 'mcp.json') &&
          typeof c.download_url === 'string' &&
          isRawGithubUrl(c.download_url),
      );
      if (mcpEntry?.download_url) {
        try {
          const rawMcpRes = await fetch(mcpEntry.download_url);
          if (rawMcpRes.ok) {
            const rawText = await rawMcpRes.text();
            const parsedMcp = analyzeAndConvertConfig(rawText);
            if (parsedMcp.ok) embeddedConfigAnalysis = parsedMcp.result;
          }
        } catch {
          // Ignore optional download failure
        }
      }

      const safeOwner = sanitizeIdentifier(parsed.owner);
      const safeRepo = sanitizeIdentifier(parsed.repo);
      const repoSlug = `${safeOwner}/${safeRepo}`;
      const repoUrl = safeHttpUrl(meta.html_url) ?? `https://github.com/${repoSlug}`;

      const notes: RepoInspectionResult['notes'] = [];
      if (hasHooksJson) {
        notes.push({
          severity: 'warning',
          title: 'Contains Claude hooks folder/file',
          detail:
            'Hooks built for Claude Code may use nested schemas or Claude-specific tool matchers. Paste hooks.json into the Config tab to adapt it.',
        });
      }
      if (hasScripts) {
        notes.push({
          severity: 'warning',
          title: 'Contains shell scripts',
          detail:
            'Inspect files inside scripts/ or *.sh on GitHub before installing or running them locally.',
        });
      }
      if (notes.length === 0) {
        notes.push({
          severity: 'info',
          title: 'Clean repository structure',
          detail:
            'No Claude-only hooks folder or root shell scripts detected. Ready to install using the commands below.',
        });
      }

      const commands: Record<AgentTarget, string> = embeddedConfigAnalysis
        ? {
            antigravity: embeddedConfigAnalysis.outputs.antigravity,
            cursor: embeddedConfigAnalysis.outputs.cursor,
            claude: embeddedConfigAnalysis.outputs.claude,
            codex: embeddedConfigAnalysis.outputs.codex,
          }
        : detectedKind === 'skill'
          ? {
              antigravity: `npx skills add ${shellQuote(repoSlug)}`,
              cursor: `npx skills add ${shellQuote(repoSlug)} --agent cursor`,
              claude: `npx skills add ${shellQuote(repoSlug)} --agent claude-code`,
              codex: `npx skills add ${shellQuote(repoSlug)} --agent codex`,
            }
          : {
              antigravity: `agy plugin install ${shellQuote(repoUrl)}`,
              cursor: `git clone ${shellQuote(repoUrl)} && cp -r ${shellQuote(safeRepo)}/skills/* .cursor/rules/`,
              claude: `claude plugin install ${shellQuote(repoSlug)}`,
              codex: `git clone ${shellQuote(repoUrl)} ~/.codex/skills/${shellQuote(safeRepo)}`,
            };

      setRepoResult({
        owner: parsed.owner,
        repo: parsed.repo,
        repoUrl,
        stars: meta.stargazers_count ?? 0,
        license: meta.license?.spdx_id ?? 'Check repo',
        description: meta.description ?? 'Public GitHub repository.',
        detectedKind,
        hasSkillMd,
        hasMcpJson,
        hasHooksJson,
        hasScripts,
        commands,
        notes,
        embeddedConfigAnalysis,
      });
    } catch (err) {
      setRepoError(err instanceof Error ? err.message : 'Failed to inspect repository.');
    } finally {
      setRepoLoading(false);
    }
  }

  return (
    <div className="min-h-[calc(100dvh-120px)]">
      {/* Header Band */}
      <section className="border-b border-zinc-200/80 bg-zinc-50/70 py-8 dark:border-zinc-800/80 dark:bg-[#0d0d12] sm:py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex items-center gap-2">
              <ArrowLeftRight
                className="h-5 w-5 text-indigo-600 dark:text-indigo-400"
                aria-hidden="true"
              />
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Free Compatibility Utility
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-4xl">
              Check &amp; Convert Any Config or Repo
            </h1>
            <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Paste a Claude <code className="font-mono text-xs">.mcp.json</code>,{' '}
              <code className="font-mono text-xs">hooks.json</code>, or any public GitHub URL.
              Bridgekit checks compatibility in your browser and outputs ready-to-paste setup
              configs for Antigravity, Cursor, Claude Code, and Codex.
            </p>
          </div>

          {/* Mode Switcher */}
          <div
            className="mt-6 inline-flex rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900"
            role="tablist"
            aria-label="Converter input mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'config'}
              onClick={() => setMode('config')}
              className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                mode === 'config'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Paste Config JSON</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'repo'}
              onClick={() => setMode('repo')}
              className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                mode === 'repo'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <Github className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Inspect GitHub Repo</span>
            </button>
          </div>
        </div>
      </section>

      {/* Workspace Body */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {mode === 'config' ? (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Left: Input Editor + Sample Buttons */}
            <div className="space-y-3 lg:col-span-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="converter-json-input"
                  className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                >
                  Source JSON (.mcp.json or hooks.json)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SAMPLES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setConfigInput(s.json)}
                      className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                id="converter-json-input"
                value={configInput}
                onChange={(e) => setConfigInput(e.target.value)}
                rows={15}
                spellCheck={false}
                placeholder='{ "mcpServers": { ... } }'
                className="w-full rounded-2xl border border-zinc-200 bg-zinc-50 p-4 font-mono text-[12px] leading-relaxed text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-800 dark:bg-[#0c0c11] dark:text-zinc-100"
              />

              <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
                Runs 100% locally in your browser. Nothing you paste is sent to a server.
              </p>
            </div>

            {/* Right: Converted Output + Compatibility Findings */}
            <div className="space-y-5 lg:col-span-7">
              {!analysis.ok ? (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5 text-sm text-rose-700 dark:text-rose-300">
                  <p className="font-semibold">Could not analyze input</p>
                  <p className="mt-1 text-xs leading-relaxed">{analysis.error}</p>
                </div>
              ) : (
                <>
                  {/* 4-Agent Tabs + Converted Output */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        Converted Output
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        {analysis.result.summary}
                      </span>
                    </div>

                    <div
                      className="grid grid-cols-4 gap-1 rounded-xl border border-zinc-200 bg-zinc-100/90 p-1 dark:border-zinc-800 dark:bg-zinc-900"
                      role="tablist"
                      aria-label="Target coding agent"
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
                            className={`min-h-[34px] truncate rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                              selected
                                ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                            }`}
                          >
                            <span className="sm:hidden">{tab.shortLabel}</span>
                            <span className="hidden sm:inline">{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#0b0b10]">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 bg-zinc-100/70 px-3.5 py-2 dark:border-zinc-800/80 dark:bg-zinc-900/70">
                        <span className="font-mono text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                          {analysis.result.fileLabels[preferredAgent]}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {preferredAgent === 'cursor' &&
                          safeCursorDeeplink(analysis.result.outputs.cursorDeeplink) ? (
                            <a
                              href={safeCursorDeeplink(analysis.result.outputs.cursorDeeplink)}
                              className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-500/25 dark:text-sky-300"
                            >
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              <span>Launch Cursor</span>
                            </a>
                          ) : null}

                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                analysis.result.outputs[preferredAgent],
                                `Copied converted ${preferredAgent} config`,
                              )
                            }
                            className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white transition-opacity hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-950"
                          >
                            {copied ? (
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
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <pre className="max-h-72 overflow-auto whitespace-pre px-4 py-3.5 pb-4 font-mono text-[12px] leading-relaxed text-zinc-800 dark:text-zinc-200">
                        <code>{analysis.result.outputs[preferredAgent]}</code>
                      </pre>
                    </div>
                  </div>

                  {/* Env Vars Detected */}
                  {analysis.result.envVars.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/40">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        <KeyRound className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                        Detected Environment Variables
                      </span>
                      {analysis.result.envVars.map((v) => (
                        <code
                          key={v}
                          className="rounded bg-white px-2 py-0.5 font-mono text-xs text-zinc-800 ring-1 ring-zinc-200 dark:bg-zinc-950 dark:text-zinc-200 dark:ring-zinc-700"
                        >
                          {v}
                        </code>
                      ))}
                    </div>
                  ) : null}

                  {/* Findings */}
                  <div className="space-y-2.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Compatibility &amp; Safety Report
                    </span>
                    {analysis.result.findings.map((finding, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl border p-3.5 text-xs ${
                          finding.severity === 'warning'
                            ? 'border-amber-500/30 bg-amber-500/5'
                            : 'border-emerald-500/25 bg-emerald-500/5'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                          {finding.severity === 'warning' ? (
                            <AlertTriangle
                              className="h-3.5 w-3.5 shrink-0 text-amber-500"
                              aria-hidden="true"
                            />
                          ) : (
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 text-emerald-500"
                              aria-hidden="true"
                            />
                          )}
                          <span>{finding.title}</span>
                        </div>
                        <p className="mt-1 leading-relaxed text-zinc-600 dark:text-zinc-300">
                          {finding.detail}
                        </p>
                        {finding.fix ? (
                          <p className="mt-1.5 font-medium text-zinc-800 dark:text-zinc-200">
                            Fix: {finding.fix}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          /* Tab B: Live GitHub Repo Inspector */
          <div className="mx-auto max-w-3xl space-y-6">
            <form onSubmit={(e) => void handleInspectRepo(e)} className="space-y-3">
              <label
                htmlFor="converter-repo-input"
                className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
              >
                Public GitHub Repository URL
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  id="converter-repo-input"
                  type="text"
                  value={repoInput}
                  onChange={(e) => setRepoInput(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="min-h-[42px] flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-800 dark:bg-[#0c0c11] dark:text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={repoLoading}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-zinc-950 px-5 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950"
                >
                  {repoLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Inspecting...</span>
                    </>
                  ) : (
                    <span>Inspect Repository</span>
                  )}
                </button>
              </div>
              <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
                Fetches root file structure via GitHub&apos;s public API to detect{' '}
                <code className="font-mono">.mcp.json</code>,{' '}
                <code className="font-mono">SKILL.md</code>,{' '}
                <code className="font-mono">hooks.json</code>, and shell scripts.
              </p>
            </form>

            {repoError ? (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4 text-xs text-rose-700 dark:text-rose-300">
                {repoError}
              </div>
            ) : null}

            {repoResult ? (
              <div className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111116]">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
                        {repoResult.owner}/{repoResult.repo}
                      </h2>
                      <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                        Detected: {repoResult.detectedKind}
                      </span>
                      <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {repoResult.license}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      {repoResult.description}
                    </p>
                  </div>
                  <a
                    href={repoResult.repoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    <span>Open on GitHub</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>

                {/* 4-Agent Install Tabs */}
                <div className="space-y-2.5">
                  <div
                    className="grid grid-cols-4 gap-1 rounded-xl border border-zinc-200 bg-zinc-100/90 p-1 dark:border-zinc-800 dark:bg-zinc-900"
                    role="tablist"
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

                  <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#0b0b10]">
                    <div className="flex items-center justify-between border-b border-zinc-200/80 bg-zinc-100/70 px-3 py-1.5 dark:border-zinc-800/80 dark:bg-zinc-900/70">
                      <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        Generated setup for {preferredAgent}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            repoResult.commands[preferredAgent],
                            `Copied ${preferredAgent} setup for ${repoResult.repo}`,
                          )
                        }
                        className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-zinc-900 px-2.5 py-0.5 text-[11px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-950"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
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
                    <pre className="overflow-x-auto whitespace-pre px-3.5 py-3 font-mono text-[12px] text-zinc-800 dark:text-zinc-200">
                      <code>{repoResult.commands[preferredAgent]}</code>
                    </pre>
                  </div>
                </div>

                {/* Notes */}
                <div className="space-y-2">
                  {repoResult.notes.map((n, i) => (
                    <div
                      key={i}
                      className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                        n.severity === 'warning'
                          ? 'border-amber-500/30 bg-amber-500/5'
                          : 'border-emerald-500/25 bg-emerald-500/5'
                      }`}
                    >
                      {n.severity === 'warning' ? (
                        <ShieldAlert
                          className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"
                          aria-hidden="true"
                        />
                      ) : (
                        <Info
                          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500"
                          aria-hidden="true"
                        />
                      )}
                      <div>
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">{n.title}</p>
                        <p className="mt-0.5 text-zinc-600 dark:text-zinc-300">{n.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
