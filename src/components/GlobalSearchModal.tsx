import Fuse from 'fuse.js';
import { ArrowRight, Search, Star, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogPlugin } from '../types/catalog.ts';
import { formatStars } from './PluginCard.tsx';
import { EntryKindBadge, OverallStatusBadge } from './StatusBadges.tsx';

interface GlobalSearchModalProps {
  open: boolean;
  entries: CatalogPlugin[];
  onClose: () => void;
  onSelect: (plugin: CatalogPlugin) => void;
}

const QUICK_PICKS = ['Postgres', 'Playwright', 'GitHub', 'React', 'Code Review', 'Security'];

export function GlobalSearchModal({
  open,
  entries,
  onClose,
  onSelect,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const fuse = useMemo(
    () =>
      new Fuse(entries, {
        keys: [
          { name: 'displayName', weight: 0.35 },
          { name: 'name', weight: 0.25 },
          { name: 'description', weight: 0.2 },
          { name: 'tags', weight: 0.1 },
          { name: 'category', weight: 0.05 },
          { name: 'sourceRepo', weight: 0.05 },
        ],
        threshold: 0.24,
        ignoreLocation: true,
      }),
    [entries],
  );

  const results = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return [...entries]
        .filter((e) => e.compatibility.overallStatus !== 'upstream-only')
        .sort((a, b) => b.stars - a.stars)
        .slice(0, 8);
    }
    return fuse
      .search(trimmed)
      .slice(0, 12)
      .map((r) => r.item);
  }, [entries, fuse, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          results.length > 0 ? (prev - 1 + results.length) % results.length : 0,
        );
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        onSelect(results[activeIndex]);
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, results, activeIndex, onClose, onSelect]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[10vh] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Search all tools across Bridgekit"
      onClick={onClose}
    >
      <div
        className="animate-modal-in w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111116]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 border-b border-zinc-200 px-4 py-3.5 dark:border-zinc-800">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search plugins, skills, and MCP servers..."
            aria-label="Search plugins, skills, and MCP servers"
            className="w-full bg-transparent text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-50 dark:placeholder:text-zinc-500"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <kbd className="hidden rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400 sm:inline-block">
              ESC
            </kbd>
          )}
        </div>

        {/* Quick-pick suggestions when query is empty */}
        {!query.trim() ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-100 bg-zinc-50/70 px-4 py-2.5 dark:border-zinc-800/80 dark:bg-zinc-900/40">
            <span className="pr-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Try:
            </span>
            {QUICK_PICKS.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setQuery(term)}
                className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
              >
                {term}
              </button>
            ))}
          </div>
        ) : null}

        {/* Results List */}
        <div className="max-h-[55vh] overflow-y-auto py-1.5">
          {results.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                No matching tools for &ldquo;{query}&rdquo;
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Try searching by framework, database, or task like &ldquo;sql&rdquo;, &ldquo;testing&rdquo;, or &ldquo;docs&rdquo;.
              </p>
            </div>
          ) : (
            <>
              <p className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                {query.trim() ? `Matches (${results.length})` : 'Popular across all categories'}
              </p>
              <div role="listbox" aria-label="Search results">
                {results.map((item, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onSelect(item);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors ${
                        isActive
                          ? 'bg-zinc-100 dark:bg-zinc-800/80'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                            {item.displayName}
                          </span>
                          <EntryKindBadge kind={item.kind} />
                          <OverallStatusBadge status={item.compatibility.overallStatus} />
                        </div>
                        <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                          {item.description}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        {item.stars > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 tabular-nums dark:text-zinc-400">
                            <Star
                              className="h-3 w-3 fill-amber-400/80 text-amber-500 dark:text-amber-400"
                              aria-hidden="true"
                            />
                            {formatStars(item.stars)}
                          </span>
                        ) : null}
                        <ArrowRight
                          className={`h-3.5 w-3.5 transition-opacity ${
                            isActive ? 'text-indigo-500 opacity-100' : 'text-zinc-400 opacity-40'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer Hints */}
        <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50/70 px-4 py-2 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/40 dark:text-zinc-400">
          <span>Use ↑↓ to move, Enter to open details &amp; install</span>
          <span className="tabular-nums">{entries.length} tools indexed</span>
        </div>
      </div>
    </div>
  );
}
