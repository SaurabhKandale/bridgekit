import { Check, Copy, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { EntryKind } from '../types/catalog.ts';

interface SubmitModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (message: string) => void;
}

function parseGithubUrl(raw: string): { owner: string; repo: string } | null {
  const cleaned = raw.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return { owner: parts[0], repo: parts[1] };
  }
  return null;
}

export function SubmitModal({ open, onClose, onNotify }: SubmitModalProps) {
  const [repoInput, setRepoInput] = useState('');
  const [kind, setKind] = useState<EntryKind>('plugin');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const generatedSnippet = useMemo(() => {
    const parsed = parseGithubUrl(repoInput);
    const owner = parsed?.owner ?? 'org-or-user';
    const repo = parsed?.repo ?? 'repo-name';
    const id = repo.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    return JSON.stringify(
      {
        id,
        label: parsed ? `${owner}/${repo}` : 'My Plugin / Skill / MCP',
        type: 'github-repo',
        defaultKind: kind,
        owner,
        repo,
        branch: 'main',
        enabled: true,
      },
      null,
      2,
    );
  }, [repoInput, kind]);

  if (!open) return null;

  async function handleCopyTemplate() {
    try {
      await navigator.clipboard.writeText(generatedSnippet);
    } catch {
      const el = document.createElement('textarea');
      el.value = generatedSnippet;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    onNotify('Copied data/sources.json entry');
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-modal-in w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#111115]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="submit-modal-title"
              className="text-lg font-semibold text-zinc-950 dark:text-zinc-50"
            >
              Submit a Plugin, Skill, or MCP Server
            </h2>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              100% open source. Every submission is checked for compatibility and requirements
              before listing.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
          {/* Quick interactive generator */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="submit-repo-input"
                className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
              >
                GitHub repository URL or owner/repo
              </label>
              <input
                id="submit-repo-input"
                type="text"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className="min-h-[36px] w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0b0b10] dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="submit-kind-select"
                className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
              >
                Tool type
              </label>
              <select
                id="submit-kind-select"
                value={kind}
                onChange={(e) => setKind(e.target.value as EntryKind)}
                className="min-h-[36px] w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0b0b10] dark:text-zinc-100"
              >
                <option value="plugin">Plugin</option>
                <option value="skill">Skill</option>
                <option value="mcp-server">MCP Server</option>
              </select>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#0b0b10]">
            <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-1.5 dark:border-zinc-800">
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                data/sources.json
              </span>
              <button
                type="button"
                onClick={() => void handleCopyTemplate()}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-zinc-900 px-2.5 py-0.5 text-[11px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-950"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400 dark:text-emerald-600" aria-hidden="true" />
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
            <pre className="overflow-x-auto p-3 font-mono text-[11.5px] leading-relaxed text-zinc-800 dark:text-zinc-200">
              <code>{generatedSnippet}</code>
            </pre>
          </div>

          <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
            Add this block to <code className="font-mono">data/sources.json</code> in a pull
            request. Before publishing, we check setup files, system requirements, local script
            usage, and cross-agent compatibility, then update{' '}
            <code className="font-mono">public/catalog.json</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
