import { Check, Copy, ExternalLink, FileJson } from 'lucide-react';
import { useState } from 'react';
import { BrandLogo } from './BrandLogo.tsx';
import type { AppRoute } from './Navbar.tsx';

interface FooterProps {
  generatedAt?: string;
  totalEntries: number;
  onNavigate: (route: AppRoute) => void;
  onOpenSubmit: () => void;
  onNotify: (message: string) => void;
}

export function Footer({
  generatedAt,
  totalEntries,
  onNavigate,
  onOpenSubmit,
  onNotify,
}: FooterProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const catalogUrl =
    typeof window !== 'undefined'
      ? new URL('./catalog.json', window.location.href).href
      : './catalog.json';

  async function handleCopyCatalogUrl() {
    try {
      await navigator.clipboard.writeText(catalogUrl);
    } catch {
      const el = document.createElement('textarea');
      el.value = catalogUrl;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedUrl(true);
    onNotify('Copied catalog.json URL for AI agents & scripts');
    window.setTimeout(() => setCopiedUrl(false), 1800);
  }

  return (
    <footer className="border-t border-zinc-200/80 bg-zinc-50/70 dark:border-zinc-800/80 dark:bg-[#07070b]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="space-y-3 md:col-span-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950">
                <BrandLogo className="h-[19px] w-[19px]" />
              </span>
              <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Bridgekit
              </span>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Free, open-source directory making plugins, step-by-step skills, and Model Context
              Protocol (MCP) tool servers easy to search and install in any coding agent.
            </p>
            <p className="text-[11.5px] text-zinc-500 tabular-nums dark:text-zinc-500">
              {totalEntries} indexed tools
              {generatedAt
                ? ` · updated ${new Date(generatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
                : ''}
            </p>
          </div>

          <div className="space-y-2.5 md:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Catalogs
            </h3>
            <ul className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <li>
                <a
                  href="#/plugins"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('plugins');
                  }}
                  className="hover:text-zinc-950 dark:hover:text-zinc-100"
                >
                  Plugins
                </a>
              </li>
              <li>
                <a
                  href="#/skills"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('skills');
                  }}
                  className="hover:text-zinc-950 dark:hover:text-zinc-100"
                >
                  Skills (Instruction Guides)
                </a>
              </li>
              <li>
                <a
                  href="#/mcp"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('mcp');
                  }}
                  className="hover:text-zinc-950 dark:hover:text-zinc-100"
                >
                  MCP Servers (External Tools)
                </a>
              </li>
              <li>
                <a
                  href="#/stacks"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('stacks');
                  }}
                  className="hover:text-zinc-950 dark:hover:text-zinc-100"
                >
                  1-Click Starter Stacks
                </a>
              </li>
              <li>
                <a
                  href="#/convert"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('convert');
                  }}
                  className="hover:text-zinc-950 dark:hover:text-zinc-100"
                >
                  Config &amp; Repo Converter
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenSubmit}
                  className="hover:text-zinc-950 dark:hover:text-zinc-100"
                >
                  Suggest a GitHub Repository
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 md:col-span-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Open JSON Data Feed
            </h3>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Let your coding agent search tools, read compatibility notes, and grab install
              commands directly from this free JSON file. No account needed.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href="./catalog.json"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-[11px] font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <FileJson className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                <span>catalog.json</span>
                <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
              </a>

              <a
                href="./llms.txt"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <span>llms.txt</span>
                <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={() => void handleCopyCatalogUrl()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                    <span>URL Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy JSON URL</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
